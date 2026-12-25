import { IsNotEmpty, IsUrl, IsOptional, IsNumber, Min } from 'class-validator';


export class ExtractAudioDto {
  @IsNotEmpty({ message: 'O link não pode estar vazio.' })
  @IsUrl({}, { message: 'Por favor, insira uma URL válida.' })
  url: string;

  @IsOptional()
  @IsNumber({}, { message: 'O início deve ser um número.' })
  @Min(0, { message: 'O início não pode ser negativo.' })
  inicio?: number;
}
