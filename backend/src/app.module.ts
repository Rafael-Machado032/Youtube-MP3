import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AudioModule } from './audio/audio.module.js';

@Module({
  imports: [AudioModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
