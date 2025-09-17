import { Instance } from '@entities/instances.entity';
import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class InstancesService {
  constructor(
    @InjectRepository(Instance)
    private readonly instanceRepository: Repository<Instance>,
  ) {}

  async findInstanceByInstanceId(instanceId: string): Promise<Instance | null> {
    try {
      return await this.instanceRepository.findOne({
        where: {
          instanceId,
        },
        relations: ['company'],
      });
    } catch (error) {
      throw new InternalServerErrorException(error);
    }
  }

  async updateFlow(
    instanceId: string,
    flowKey: string,
    flowConfig?: Record<string, unknown>,
  ): Promise<Instance> {
    try {
      const instance = await this.instanceRepository.findOne({
        where: { instanceId },
      });
      if (!instance) {
        throw new NotFoundException('Instance not found');
      }
      instance.flowKey = flowKey;
      instance.flowConfig = flowConfig || null;
      return await this.instanceRepository.save(instance);
    } catch (error) {
      throw new InternalServerErrorException(error);
    }
  }
}
