import { Injectable, Logger } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { UploadFileDto } from '@modules/teams/dto/upload-image.dto';
import {
  AWS_ACCESS_KEY_ID,
  AWS_REGION,
  AWS_SECRET_ACCESS_KEY,
} from './environment.config';
import {
  EnumS3Bucket,
  EnumS3Folder,
  EnumMimeType,
} from '@constants/enum-aws.const';

@Injectable()
export class S3Service {
  private readonly s3: S3Client;
  private readonly region: string = AWS_REGION;
  private readonly logger = new Logger(S3Service.name);

  constructor() {
    if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY) {
      throw new Error('AWS credentials are required');
    }

    this.s3 = new S3Client({
      region: this.region,
      credentials: {
        accessKeyId: AWS_ACCESS_KEY_ID,
        secretAccessKey: AWS_SECRET_ACCESS_KEY,
      },
    });
  }

  private buildFileUrl(bucket: EnumS3Bucket, key: string): string {
    return `https://${bucket}.s3.${this.region}.amazonaws.com/${key}`;
  }

  async uploadFile(
    file: UploadFileDto,
    bucketName: EnumS3Bucket = EnumS3Bucket.PROFILE_IMAGES,
  ) {
    const key = file.originalname;
    this.logger.log(
      `Iniciando upload de arquivo: ${key} para bucket: ${bucketName}`,
    );

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    });

    await this.s3.send(command);

    const fileUrl = this.buildFileUrl(bucketName, key);
    this.logger.log(`Upload concluído: ${fileUrl}`);
    return fileUrl;
  }

  async uploadAudioFile(
    audioBuffer: Buffer,
    fileName: string,
    contentType: string = EnumMimeType.AUDIO_OGG,
  ): Promise<string> {
    const key = `${EnumS3Folder.AUDIOS}/${fileName}`;
    this.logger.log(
      `Iniciando upload de áudio: ${fileName} para bucket: ${EnumS3Bucket.WHATSAPP_AUDIOS}`,
    );

    const command = new PutObjectCommand({
      Bucket: EnumS3Bucket.WHATSAPP_AUDIOS,
      Key: key,
      Body: audioBuffer,
      ContentType: contentType,
    });

    await this.s3.send(command);

    const fileUrl = this.buildFileUrl(EnumS3Bucket.WHATSAPP_AUDIOS, key);
    this.logger.log(`Upload de áudio concluído: ${fileUrl}`);
    return fileUrl;
  }

  async deleteFile(fileUrl: string) {
    const key = fileUrl.split('/').pop();
    if (!key) {
      this.logger.warn(`Nenhuma key encontrada na URL: ${fileUrl}`);
      return;
    }

    this.logger.log(
      `Iniciando exclusão do arquivo: ${key} do bucket: ${EnumS3Bucket.PROFILE_IMAGES}`,
    );

    const command = new DeleteObjectCommand({
      Bucket: EnumS3Bucket.PROFILE_IMAGES,
      Key: key,
    });

    await this.s3.send(command);

    this.logger.log(`Arquivo deletado com sucesso: ${key}`);
  }
}
