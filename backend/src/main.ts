import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    exposedHeaders: ['Content-Disposition'], // Permite o frontend ler o nome do arquivo
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  const server = await app.listen(3001);
  server.setTimeout(600000); // 10 minutos para downloads longos

  console.log('Backend rodando em: http://localhost:3001');
}
bootstrap();
