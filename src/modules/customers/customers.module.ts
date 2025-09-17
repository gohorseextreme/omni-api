import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersService } from '@modules/customers/customers.service';
import { CustomersController } from '@modules/customers/customers.controller';
import { Customer } from '@entities/customer.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { IntegrationsModule } from '@modules/integrations/integrations.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Customer]),
    JwtModule,
    ConfigModule,
    forwardRef(() => TicketsModule),
    IntegrationsModule
  ],
  providers: [CustomersService],
  controllers: [CustomersController],
  exports: [CustomersService],
})
export class CustomersModule {}
