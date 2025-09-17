import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Instance } from '@entities/instances.entity';
import { InstancesService } from './instances.service';

@Module({
  imports: [TypeOrmModule.forFeature([Instance])],
  controllers: [],
  providers: [InstancesService],
  exports: [InstancesService],
})
export class InstancesModule {}
