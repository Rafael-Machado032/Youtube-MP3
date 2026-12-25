'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import Image from 'next/image';
import {
    VideoItem,
    buscarInfoAudio,
    buscarPreviewAudio,
    baixarArquivoAudio,
} from '@/services/audioService';

function converterDuracaoParaSegundos(duracao: string): number {
    if (!duracao || duracao === '--:--') return 0;
    const partes = duracao.split(':').map(Number);
    if (partes.some(isNaN)) return 0;

    if (partes.length === 3) {
        return partes[0] * 3600 + partes[1] * 60 + partes[2];
    }
    if (partes.length === 2) {
        return partes[0] * 60 + partes[1];
    }
    return 0;
}

function formatarTempoTotal(totalSegundos: number): string {
    const horas = Math.floor(totalSegundos / 3600);
    const minutos = Math.floor((totalSegundos % 3600) / 60);
    const segundos = totalSegundos % 60;

    if (horas > 0) {
        return `${horas}h ${String(minutos).padStart(2, '0')}m ${String(segundos).padStart(2, '0')}s`;
    }
    return `${minutos}m ${String(segundos).padStart(2, '0')}s`;
}

export default function Home() {
    const [url, setUrl] = useState('');
    const [videos, setVideos] = useState<VideoItem[]>([]);
    const [totalVideos, setTotalVideos] = useState(0);
    const [selecionados, setSelecionados] = useState<string[]>([]);
    const [buscando, setBuscando] = useState(false);
    const [carregandoMais, setCarregandoMais] = useState(false);
    const [baixando, setBaixando] = useState(false);
    const [progressoTexto, setProgressoTexto] = useState('');
    const [porcentagem, setPorcentagem] = useState(0);
    const [segundosRestantes, setSegundosRestantes] = useState<number | null>(null);

    useEffect(() => {
        if (!baixando || segundosRestantes === null || segundosRestantes <= 0) return;

        const timer = setInterval(() => {
            setSegundosRestantes((prev) => (prev !== null && prev > 1 ? prev - 1 : 1));
        }, 1000);

        return () => clearInterval(timer);
    }, [baixando, segundosRestantes]);


    const cancelarRef = useRef(false);
    const abortControllerRef = useRef<AbortController | null>(null);

    function handleCancelarDownload() {
        cancelarRef.current = true;
        abortControllerRef.current?.abort(); // Corta as requisições ativas na hora!
        setProgressoTexto('Cancelando downloads...');
    }

    const [erro, setErro] = useState('');

    const [previewAtivo, setPreviewAtivo] = useState<{
        id: string;
        title: string;
        streamUrl: string;
    } | null>(null);
    const [carregandoPreviewId, setCarregandoPreviewId] = useState<string | null>(null);

    const tempoTotalFormatado = useMemo(() => {
        const totalSegundos = videos
            .filter((v) => selecionados.includes(v.id))
            .reduce((acc, video) => acc + converterDuracaoParaSegundos(video.duration), 0);

        return formatarTempoTotal(totalSegundos);
    }, [videos, selecionados]);

    async function handleBuscar(e: React.FormEvent) {
        e.preventDefault();
        if (!url.trim()) return;

        setBuscando(true);
        setErro('');
        setVideos([]);
        setTotalVideos(0);
        setSelecionados([]);
        setProgressoTexto('');
        setPorcentagem(0);
        setPreviewAtivo(null);

        try {
            const { items, total } = await buscarInfoAudio(url, 0);
            setVideos(items);
            setTotalVideos(total);
            setSelecionados(items.map((v) => v.id));
        } catch (err: unknown) {
            setErro(err instanceof Error ? err.message : 'Erro ao conectar com o servidor.');
        } finally {
            setBuscando(false);
        }
    }

    async function handleCarregarMais() {
        if (!url.trim() || carregandoMais) return;

        setCarregandoMais(true);
        setErro('');

        try {
            const { items } = await buscarInfoAudio(url, videos.length);
            setVideos((prev) => [...prev, ...items]);
            setSelecionados((prev) => Array.from(new Set([...prev, ...items.map((v) => v.id)])));
        } catch (err: unknown) {
            setErro(err instanceof Error ? err.message : 'Erro ao carregar mais faixas.');
        } finally {
            setCarregandoMais(false);
        }
    }

    async function handlePreview(e: React.MouseEvent, video: VideoItem) {
        e.stopPropagation();

        if (previewAtivo?.id === video.id) {
            setPreviewAtivo(null);
            return;
        }

        setCarregandoPreviewId(video.id);
        setErro('');

        try {
            const data = await buscarPreviewAudio(video.url);
            setPreviewAtivo({
                id: video.id,
                title: video.title,
                streamUrl: data.streamUrl,
            });
        } catch (err: unknown) {
            setErro(err instanceof Error ? err.message : 'Erro ao carregar pré-escuta.');
        } finally {
            setCarregandoPreviewId(null);
        }
    }

    function toggleSelecao(id: string) {
        setSelecionados((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    }

    function toggleTodos() {
        if (selecionados.length === videos.length) {
            setSelecionados([]);
        } else {
            setSelecionados(videos.map((v) => v.id));
        }
    }

    async function handleBaixarSelecionados() {
        const fila = videos.filter((v) => selecionados.includes(v.id));
        if (fila.length === 0) return;

        cancelarRef.current = false;
        abortControllerRef.current = new AbortController();

        setBaixando(true);
        setErro('');
        setPorcentagem(5);
        setSegundosRestantes(null);

        const inicioLote = Date.now();
        let processados = 0;
        let sucessos = 0;
        let falhas = 0;
        let indiceAtual = 0;
        const LIMITE_SIMULTANEO = 1; // 1 por vez evita bloqueio do YouTube e sobrecarga na VPS

        async function baixarProximo() {
            while (indiceAtual < fila.length && !cancelarRef.current) {
                const i = indiceAtual++;
                const item = fila[i];

                setProgressoTexto(`Baixando (${processados + 1} de ${fila.length}): ${item.title}`);

                try {
                    const resultado = await baixarArquivoAudio(
                        item.url,
                        item.title,
                        abortControllerRef.current?.signal
                    );

                    if (resultado && !cancelarRef.current) {
                        const downloadUrl = window.URL.createObjectURL(resultado.blob);
                        const link = document.createElement('a');
                        link.href = downloadUrl;
                        link.download = resultado.nomeArquivo;
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        window.URL.revokeObjectURL(downloadUrl);
                        sucessos++;
                    }
                } catch (err) {
                    if (err instanceof Error && err.name === 'AbortError') return;
                    falhas++;
                    console.error(`Falha ao baixar ${item.title}`, err);
                } finally {
                    if (!cancelarRef.current) {
                        processados++;
                        const perc = Math.round((processados / fila.length) * 100);
                        setPorcentagem(perc);

                        const faltam = fila.length - processados;
                        if (faltam > 0) {
                            const decorridoSeg = (Date.now() - inicioLote) / 1000;
                            const mediaPorItem = decorridoSeg / processados;
                            setSegundosRestantes(Math.round(mediaPorItem * faltam));
                        } else {
                            setSegundosRestantes(null);
                        }
                    }
                }
            }
        }

        const trabalhadores = Array.from(
            { length: Math.min(LIMITE_SIMULTANEO, fila.length) },
            () => baixarProximo()
        );

        await Promise.all(trabalhadores);

        setBaixando(false);
        setSegundosRestantes(null);

        if (cancelarRef.current) {
            setProgressoTexto(`Download cancelado. (${sucessos} baixados de ${fila.length})`);
        } else if (falhas > 0) {
            setProgressoTexto(`Concluído com avisos: ${sucessos} baixados, ${falhas} falharam.`);
            setErro(`O servidor retornou erro (500) em ${falhas} música(s). Verifique os logs do backend.`);
        } else {
            setProgressoTexto('Todos os downloads selecionados foram concluídos!');
        }
    }




    return (
        <main className="relative min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-4 sm:p-6 overflow-x-hidden selection:bg-rose-500/30 selection:text-rose-200">
            <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-125 h-75 bg-linear-to-tr from-red-600/20 via-rose-500/10 to-transparent blur-3xl rounded-full" />

            <div className="relative w-full max-w-2xl bg-zinc-900/75 backdrop-blur-xl border border-zinc-800/80 rounded-3xl p-6 sm:p-8 shadow-[0_0_50px_-12px_rgba(0,0,0,0.8)] my-6">
                <div className="flex flex-col items-center text-center mb-8">
                    <div className="w-14 h-14 rounded-2xl bg-linear-to-br from-red-500 to-rose-700 flex items-center justify-center shadow-lg shadow-red-600/25 mb-4 ring-1 ring-white/10">
                        <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                        </svg>
                    </div>

                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-linear-to-r from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
                        Extrator de Áudio & Playlist
                    </h1>
                    <p className="text-sm text-zinc-400 mt-1.5 max-w-md">
                        Baixe músicas individuais ou playlists completas em alta fidelidade com capa e tags organizadas.
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-800/80 text-zinc-300 border border-zinc-700/70">
                            MP3 320kbps
                        </span>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-800/80 text-zinc-300 border border-zinc-700/70">
                            Capa HD Embutida
                        </span>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-800/80 text-zinc-300 border border-zinc-700/70">
                            Metadados ID3
                        </span>
                    </div>
                </div>

                <form onSubmit={handleBuscar} className="relative flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-zinc-500">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                            </svg>
                        </div>
                        <input
                            type="url"
                            placeholder="Cole o link do vídeo ou da playlist aqui..."
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            disabled={buscando || baixando}
                            className="w-full pl-11 pr-4 py-3.5 bg-zinc-950/90 border border-zinc-800 rounded-2xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20 transition disabled:opacity-50"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={buscando || baixando}
                        className="px-6 py-3.5 bg-linear-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 disabled:from-zinc-800 disabled:to-zinc-800 text-white text-sm font-semibold rounded-2xl shadow-lg shadow-red-600/20 disabled:shadow-none transition flex items-center justify-center gap-2 min-w-32.5 cursor-pointer"
                    >
                        {buscando ? (
                            <>
                                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Buscando</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                </svg>
                                <span>Carregar</span>
                            </>
                        )}
                    </button>
                </form>

                {erro && (
                    <div className="mt-5 p-3.5 rounded-2xl bg-red-950/40 border border-red-900/70 text-red-300 text-xs sm:text-sm flex items-center justify-center gap-2">
                        <span>{erro}</span>
                    </div>
                )}

                {previewAtivo && (
                    <div className="mt-6 p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 shadow-inner">
                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                                <span className="text-[11px] text-red-400 font-bold uppercase tracking-wider">
                                    Pré-escuta Ativa
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPreviewAtivo(null)}
                                className="text-xs text-zinc-400 hover:text-white px-2 py-0.5 rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                            >
                                Fechar ✕
                            </button>
                        </div>
                        <p className="text-sm text-zinc-100 font-medium truncate mb-3">
                            {previewAtivo.title}
                        </p>
                        <audio
                            key={previewAtivo.streamUrl}
                            src={previewAtivo.streamUrl}
                            controls
                            autoPlay
                            className="w-full h-9 rounded-lg"
                        />
                    </div>
                )}

                {(baixando || progressoTexto) && (
                    <div className="mt-6 p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800">
                        <div className="flex justify-between items-center text-xs mb-2.5">
                            <div className="flex items-center gap-2 min-w-0 pr-4">
                                {baixando && (
                                    <span className="w-3.5 h-3.5 border-2 border-emerald-500/30 border-t-emerald-400 rounded-full animate-spin shrink-0" />
                                )}
                                <span className="text-zinc-300 font-medium truncate">
                                    {progressoTexto}
                                </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                {baixando && (
                                    <span className="text-zinc-400 text-[11px] font-mono">
                                        {segundosRestantes !== null
                                            ? `Restante: ~${formatarTempoTotal(segundosRestantes)}`
                                            : 'Calculando...'}
                                    </span>
                                )}
                                <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md">
                                    {porcentagem}%
                                </span>
                                {baixando && (
                                    <button
                                        type="button"
                                        onClick={handleCancelarDownload}
                                        className="px-2.5 py-0.5 bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/40 rounded-md text-[11px] font-semibold transition cursor-pointer"
                                    >
                                        Cancelar
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="relative w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                            <div
                                className="relative h-full transition-all duration-500 rounded-full bg-linear-to-r from-emerald-600 via-teal-400 to-emerald-500 overflow-hidden"
                                style={{ width: `${porcentagem}%` }}
                            >
                                {baixando && (
                                    <div className="absolute inset-0 bg-linear-to-r from-transparent via-white/35 to-transparent animate-pulse" />
                                )}
                            </div>
                        </div>
                    </div>
                )}



                {videos.length > 0 ? (
                    <div className="mt-7">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-zinc-800/80">
                            <div className="flex flex-col gap-1">
                                <button
                                    type="button"
                                    onClick={toggleTodos}
                                    disabled={baixando}
                                    className="text-xs sm:text-sm font-medium text-zinc-400 hover:text-white transition cursor-pointer flex items-center gap-2"
                                >
                                    <span className="w-2 h-2 rounded-full bg-zinc-600" />
                                    {selecionados.length === videos.length
                                        ? 'Desmarcar todos'
                                        : 'Marcar todos'}{' '}
                                    <span className="text-zinc-500">
                                        ({selecionados.length}/{videos.length})
                                    </span>
                                </button>
                                <span className="text-xs text-zinc-400 pl-4">
                                    Duração selecionada:{' '}
                                    <strong className="text-zinc-200 font-semibold">
                                        {tempoTotalFormatado}
                                    </strong>
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={handleBaixarSelecionados}
                                disabled={baixando || selecionados.length === 0}
                                className="px-5 py-2.5 bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:from-zinc-800 disabled:to-zinc-800 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-lg shadow-emerald-600/20 disabled:shadow-none transition flex items-center gap-2 cursor-pointer"
                            >
                                {baixando ? 'Baixando...' : `Baixar Selecionados (${selecionados.length})`}
                            </button>
                        </div>

                        <div className="mt-4 max-h-96 overflow-y-auto space-y-2.5 pr-1">
                            {videos.map((video, index) => {
                                const marcado = selecionados.includes(video.id);
                                const tocandoEste = previewAtivo?.id === video.id;
                                const carregandoEste = carregandoPreviewId === video.id;

                                return (
                                    <div
                                        key={`${video.id}-${index}`}
                                        onClick={() => !baixando && toggleSelecao(video.id)}
                                        className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer ${marcado
                                            ? 'bg-zinc-800/60 border-zinc-700/80 hover:border-zinc-600'
                                            : 'bg-zinc-950/40 border-zinc-800/40 opacity-55 hover:opacity-80'
                                            }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={marcado}
                                            onChange={() => { }}
                                            disabled={baixando}
                                            className="w-4 h-4 accent-red-600 cursor-pointer shrink-0 rounded"
                                        />
                                        <div className="relative w-20 h-12 shrink-0">
                                            <Image
                                                src={video.thumbnail}
                                                alt={video.title}
                                                width={80}
                                                height={48}
                                                unoptimized
                                                loading="lazy"
                                                className="w-full h-full object-cover rounded-xl bg-zinc-800"
                                            />
                                            <span className="absolute bottom-1 right-1 bg-black/85 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-md">
                                                {video.duration}
                                            </span>
                                        </div>
                                        <span className="text-sm text-zinc-200 line-clamp-2 flex-1">
                                            {video.title}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={(e) => handlePreview(e, video)}
                                            disabled={carregandoEste}
                                            title="Ouvir prévia"
                                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition shrink-0 cursor-pointer ${tocandoEste
                                                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                                                : 'bg-zinc-900/90 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/80'
                                                }`}
                                        >
                                            {carregandoEste ? '...' : tocandoEste ? 'Parar' : '▶ Ouvir'}
                                        </button>
                                    </div>
                                );
                            })}

                            {videos.length < totalVideos && (
                                <button
                                    type="button"
                                    onClick={handleCarregarMais}
                                    disabled={carregandoMais || baixando}
                                    className="w-full mt-3 py-3 bg-zinc-800/80 hover:bg-zinc-700/80 disabled:opacity-50 text-zinc-200 text-xs font-semibold rounded-2xl border border-zinc-700/80 transition cursor-pointer"
                                >
                                    {carregandoMais
                                        ? 'Carregando mais 50...'
                                        : `Carregar mais 50 (${videos.length} de ${totalVideos})`}
                                </button>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="mt-8 pt-6 border-t border-zinc-800/60 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                        <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-zinc-800/60">
                            <div className="text-red-400 font-bold text-xs mb-1">1. Cole o Link</div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                                Suporta vídeos únicos ou playlists inteiras.
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-zinc-800/60">
                            <div className="text-red-400 font-bold text-xs mb-1">2. Ouça e Selecione</div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                                Teste a prévia e marque só o que quiser.
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-zinc-800/60">
                            <div className="text-red-400 font-bold text-xs mb-1">3. Baixe em MP3</div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                                Download automático em 320kbps com capa.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
}
