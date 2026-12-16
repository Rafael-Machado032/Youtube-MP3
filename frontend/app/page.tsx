'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  VideoItem,
  buscarInfoAudio,
  buscarPreviewAudio,
  baixarArquivoAudio,
} from '@/services/audioService';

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
  const [erro, setErro] = useState('');

  const [previewAtivo, setPreviewAtivo] = useState<{
    id: string;
    title: string;
    streamUrl: string;
  } | null>(null);
  const [carregandoPreviewId, setCarregandoPreviewId] = useState<string | null>(null);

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

    setBaixando(true);
    setErro('');
    setPorcentagem(5);

    for (let i = 0; i < fila.length; i++) {
      const item = fila[i];
      setProgressoTexto(`Baixando ${i + 1} de ${fila.length}: ${item.title}`);

      try {
        const resultado = await baixarArquivoAudio(item.url, item.title);

        if (resultado) {
          const downloadUrl = window.URL.createObjectURL(resultado.blob);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = resultado.nomeArquivo;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.URL.revokeObjectURL(downloadUrl);
        }
      } catch (err) {
        console.error(`Falha ao baixar ${item.title}`, err);
      }

      const concluido = Math.round(((i + 1) / fila.length) * 100);
      setPorcentagem(concluido);
    }

    setBaixando(false);
    setProgressoTexto('Todos os downloads selecionados foram concluídos!');
  }
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center p-6">
      <div className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl mt-6">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-white">Extrator de Áudio & Playlist</h1>
          <p className="text-sm text-zinc-400 mt-1">
            MP3 Alta Qualidade (320kbps) com Capa e Metadados ID3
          </p>
        </div>

        <form onSubmit={handleBuscar} className="flex gap-2">
          <input
            type="url"
            placeholder="Colar link do vídeo ou playlist..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={buscando || baixando}
            className="flex-1 px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-red-600 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={buscando || baixando}
            className="px-6 py-3 bg-red-600 hover:bg-red-700 disabled:bg-zinc-700 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 min-w-35 cursor-pointer"
          >
            {buscando ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Buscando...</span>
              </>
            ) : (
              'Carregar'
            )}
          </button>
        </form>

        {erro && (
          <div className="mt-4 p-3 rounded-xl bg-red-950/50 border border-red-900 text-red-300 text-sm text-center">
            {erro}
          </div>
        )}

        {previewAtivo && (
          <div className="mt-5 p-4 rounded-xl bg-zinc-950 border border-zinc-700 shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-red-400 font-semibold uppercase tracking-wider">
                Pré-escuta
              </span>
              <button
                type="button"
                onClick={() => setPreviewAtivo(null)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Fechar ✕
              </button>
            </div>
            <p className="text-sm text-zinc-200 font-medium truncate mb-3">
              {previewAtivo.title}
            </p>
            <audio
              key={previewAtivo.streamUrl}
              src={previewAtivo.streamUrl}
              controls
              autoPlay
              className="w-full h-9"
            />
          </div>
        )}

        {(baixando || progressoTexto) && (
          <div className="mt-5 p-4 rounded-xl bg-zinc-950 border border-zinc-800">
            <div className="flex justify-between items-center text-xs mb-2">
              <span className="text-zinc-300 font-medium truncate pr-4">
                {progressoTexto}
              </span>
              <span className="text-emerald-400 font-bold shrink-0">
                {porcentagem}%
              </span>
            </div>

            <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 rounded-full ${baixando ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'
                  }`}
                style={{ width: `${porcentagem}%` }}
              />
            </div>
          </div>
        )}

        {videos.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <button
                type="button"
                onClick={toggleTodos}
                disabled={baixando}
                className="text-sm text-zinc-400 hover:text-white transition cursor-pointer"
              >
                {selecionados.length === videos.length
                  ? 'Desmarcar todos'
                  : 'Marcar todos'}{' '}
                ({selecionados.length}/{videos.length})
              </button>

              <button
                type="button"
                onClick={handleBaixarSelecionados}
                disabled={baixando || selecionados.length === 0}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-700 text-white text-sm font-semibold rounded-xl transition flex items-center gap-2 cursor-pointer"
              >
                {baixando ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Baixando...</span>
                  </>
                ) : (
                  `Baixar Selecionados (${selecionados.length})`
                )}
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto space-y-2 pr-1">
              {videos.map((video, index) => {
                const marcado = selecionados.includes(video.id);
                const tocandoEste = previewAtivo?.id === video.id;
                const carregandoEste = carregandoPreviewId === video.id;

                return (
                  <div
                    key={`${video.id}-${index}`}

                    onClick={() => !baixando && toggleSelecao(video.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition cursor-pointer ${marcado
                        ? 'bg-zinc-800/70 border-zinc-700'
                        : 'bg-zinc-950/50 border-zinc-800/50 opacity-60'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => { }}
                      disabled={baixando}
                      className="w-4 h-4 accent-red-600 cursor-pointer shrink-0"
                    />
                    <div className="relative w-20 h-12 shrink-0">
                      <Image
                        src={video.thumbnail}
                        alt={video.title}
                        width={80}
                        height={48}
                        unoptimized
                        loading="lazy"
                        className="w-full h-full object-cover rounded-lg bg-zinc-800"
                      />
                      <span className="absolute bottom-1 right-1 bg-black/80 text-white text-[10px] font-medium px-1 rounded">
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
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer ${tocandoEste
                          ? 'bg-red-600 text-white'
                          : 'bg-zinc-900 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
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
                  className="w-full mt-2 py-2.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 text-xs font-semibold rounded-xl border border-zinc-700 transition cursor-pointer"
                >
                  {carregandoMais
                    ? 'Carregando mais 50...'
                    : `Carregar mais 50 (${videos.length} de ${totalVideos})`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
