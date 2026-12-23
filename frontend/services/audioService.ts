export interface VideoItem {
    id: string;
    title: string;
    url: string;
    thumbnail: string;
    duration: string;
}

export interface PlaylistInfoResponse {
    items: VideoItem[];
    total: number;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function buscarInfoAudio(
    url: string,
    inicio = 0
): Promise<PlaylistInfoResponse> {
    const res = await fetch(`${API_URL}/audio/info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, inicio }),
    });

    if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || 'Erro ao buscar informações do link.');
    }

    return res.json();
}

export async function buscarPreviewAudio(url: string): Promise<{ streamUrl: string }> {
    const res = await fetch(`${API_URL}/audio/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
    });

    if (!res.ok) {
        throw new Error('Não foi possível carregar a pré-escuta.');
    }

    return res.json();
}

export async function baixarArquivoAudio(
    url: string,
    tituloPadrao: string,
    signal?: AbortSignal
): Promise<{ blob: Blob; nomeArquivo: string } | null> {
    const response = await fetch(`${API_URL}/audio/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
        signal,
    });

    if (!response.ok) return null;

    let nomeArquivo = `${tituloPadrao}.mp3`;
    const disposition = response.headers.get('Content-Disposition');

    if (disposition && disposition.includes("filename*=UTF-8''")) {
        const nomeCodificado = disposition.split("filename*=UTF-8''")[1];
        nomeArquivo = decodeURIComponent(nomeCodificado);
    }

    const blob = await response.blob();
    return { blob, nomeArquivo };
}
