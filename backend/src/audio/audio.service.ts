import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

const execFileAsync = promisify(execFile);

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

@Injectable()
export class AudioService {
    private getYtDlpPath(): string {
        if (process.platform === 'win32') {
            return path.join(process.cwd(), 'bin', 'yt-dlp.exe');
        }
        return 'yt-dlp';
    }

    private formatarDuracao(segundos?: number): string {
        if (!segundos || isNaN(segundos)) return '--:--';
        const hrs = Math.floor(segundos / 3600);
        const mins = Math.floor((segundos % 3600) / 60);
        const secs = Math.floor(segundos % 60);

        if (hrs > 0) {
            return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        }
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    async buscarInfo(url: string, inicio = 0): Promise<PlaylistInfoResponse> {
        const ytDlpPath = this.getYtDlpPath();
        const proto = 'https://';
        const ytWatchBase = [proto, 'www.', 'youtube', '.com', '/watch?v='].join('');
        const ytThumbBase = [proto, 'i.', 'ytimg', '.com', '/vi/'].join('');

        try {
            const { stdout } = await execFileAsync(
                ytDlpPath,
                ['--flat-playlist', '--dump-single-json', '--encoding', 'utf-8', url],
                { encoding: 'utf8', maxBuffer: 1024 * 1024 * 10 },
            );

            const data = JSON.parse(stdout);

            if (data.entries && Array.isArray(data.entries)) {
                const idsVistos = new Set<string>();
                const titulosVistos = new Set<string>();

                const validos = data.entries.filter((item: any) => {
                    if (!item.id || !item.title || item.title === '[Private video]') {
                        return false;
                    }

                    const tituloNormalizado = item.title.trim().toLowerCase();

                    if (idsVistos.has(item.id) || titulosVistos.has(tituloNormalizado)) {
                        return false;
                    }

                    idsVistos.add(item.id);
                    titulosVistos.add(tituloNormalizado);
                    return true;
                });

                const items = validos.slice(inicio, inicio + 50).map((item: any) => ({
                    id: item.id,
                    title: item.title || 'Sem título',
                    url: `${ytWatchBase}${item.id}`,
                    thumbnail:
                        item.thumbnails?.[0]?.url ||
                        `${ytThumbBase}${item.id}/hqdefault.jpg`,
                    duration: this.formatarDuracao(item.duration),
                }));

                return { items, total: validos.length };
            }

            return {
                items: [
                    {
                        id: data.id,
                        title: data.title || 'Sem título',
                        url: `${ytWatchBase}${data.id}`,
                        thumbnail:
                            data.thumbnail || `${ytThumbBase}${data.id}/hqdefault.jpg`,
                        duration: this.formatarDuracao(data.duration),
                    },
                ],
                total: 1,
            };
        } catch (error) {
            console.error('Erro ao buscar informações:', error);
            throw new InternalServerErrorException(
                'Não foi possível carregar os dados do link. Verifique se o vídeo ou playlist é público.',
            );
        }
    }

    async obterStreamPreview(url: string): Promise<string> {
        const ytDlpPath = this.getYtDlpPath();

        try {
            const { stdout } = await execFileAsync(
                ytDlpPath,
                ['--no-playlist', '-f', 'bestaudio', '--get-url', url],
                { encoding: 'utf8' },
            );

            return stdout.trim();
        } catch (error) {
            console.error('Erro ao obter stream de preview:', error);
            throw new InternalServerErrorException(
                'Não foi possível carregar a pré-escuta desta faixa.',
            );
        }
    }

    async extrairAudio(url: string): Promise<{ caminhoArquivo: string; titulo: string }> {
        const tempDir = os.tmpdir();
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const ytDlpPath = this.getYtDlpPath();
        const idUnico = randomUUID();
        const caminhoArquivo = path.join(tempDir, `audio_${idUnico}.mp3`);

        const args = [
            '--extractor-args',
            'youtube:player_client=tv_embedded,ios',
            '--no-playlist',
            '--encoding',
            'utf-8',
            '-x',
            '--audio-format',
            'mp3',
            '--audio-quality',
            '0',
            '--convert-thumbnails',
            'jpg',
            '--embed-thumbnail',
            '--add-metadata',
            '--print',
            'after_move:title',
            '-o',
            caminhoArquivo,
            url,
        ];


        if (process.platform === 'win32') {
            const binDir = path.join(process.cwd(), 'bin');
            args.unshift('--ffmpeg-location', binDir);
        }

        try {
            const { stdout } = await execFileAsync(ytDlpPath, args, {
                encoding: 'utf8',
                maxBuffer: 1024 * 1024 * 50,
            });

            const linhas = stdout.trim().split('\n');
            const tituloBruto = linhas[linhas.length - 1] || '';

            const tituloLimpo =
                tituloBruto
                    .trim()
                    .replace(/[\\/:*?"<>|]/g, '')
                    .replace(/\s+/g, ' ') || 'audio_extraido';

            if (!fs.existsSync(caminhoArquivo)) {
                throw new Error('O arquivo MP3 final não foi gerado pelo yt-dlp.');
            }

            return { caminhoArquivo, titulo: tituloLimpo };
        } catch (error: any) {
            // Limpa sobras temporárias se der erro no meio do processo
            try {
                const arquivosTemp = fs.readdirSync(tempDir);
                for (const arq of arquivosTemp) {
                    if (arq.includes(idUnico)) {
                        fs.unlinkSync(path.join(tempDir, arq));
                    }
                }
            } catch { }

            const stderr = error?.stderr || error?.message || '';
            console.error('Erro detalhado do yt-dlp:', stderr);

            if (stderr.includes('Sign in to confirm') || stderr.includes('bot')) {
                throw new InternalServerErrorException(
                    'O YouTube bloqueou temporariamente o IP do servidor. Configure cookies no yt-dlp.',
                );
            }

            throw new InternalServerErrorException(
                'Não foi possível extrair o áudio.',
            );
        }
    }

}
