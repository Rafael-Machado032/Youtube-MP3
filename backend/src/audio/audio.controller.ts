import {
  Controller,
  Post,
  Body,
  StreamableFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AudioService, PlaylistInfoResponse } from './audio.service.js';
import { ExtractAudioDto } from './dto/extract-audio.dto.js';
import * as fs from 'fs';

@Controller('audio')
export class AudioController {
  constructor(private readonly audioService: AudioService) { }

  @Post('info')
  async getInfo(
    @Body() extractAudioDto: ExtractAudioDto,
  ): Promise<PlaylistInfoResponse> {
    return this.audioService.buscarInfo(
      extractAudioDto.url,
      extractAudioDto.inicio ?? 0,
    );
  }

  @Post('preview')
  async getPreview(
    @Body() extractAudioDto: ExtractAudioDto,
  ): Promise<{ streamUrl: string }> {
    const streamUrl = await this.audioService.obterStreamPreview(
      extractAudioDto.url,
    );
    return { streamUrl };
  }

  @Post('extract')
  async extract(
    @Body() extractAudioDto: ExtractAudioDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { caminhoArquivo, titulo } = await this.audioService.extrairAudio(
      extractAudioDto.url,
    );

    const nomeFinal = `${titulo}.mp3`;

    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nomeFinal)}`,
    });

    const fileStream = fs.createReadStream(caminhoArquivo);

    fileStream.on('close', () => {
      if (fs.existsSync(caminhoArquivo)) {
        fs.unlinkSync(caminhoArquivo);
      }
    });

    return new StreamableFile(fileStream);
  }
}
