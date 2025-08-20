import { DataSource } from 'typeorm';
import {
  DB_DATABASE,
  DB_HOST,
  DB_PASSWORD,
  DB_USERNAME,
} from './environment.config';

const port = process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 3306;

// TODO: Fazer implementação das migrations

const dataSource = new DataSource({
  type: 'mysql',
  host: DB_HOST,
  port: port,
  username: DB_USERNAME,
  password: DB_PASSWORD,
  database: DB_DATABASE,
  entities: ['src/entities/*.entity{.ts,.js}'],
  migrations: ['src/config/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: true,
});

export default dataSource;
