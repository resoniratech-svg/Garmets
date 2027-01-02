import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { MustChangePasswordGuard } from './auth/guards/must-change-password.guard';
import { RbacGuard } from './auth/guards/rbac.guard';
import { validateEnv } from './config/env.validation';
import { HealthModule } from './health/health.module';
import { InwardModule } from './modules/inward/inward.module';
import { MastersModule } from './modules/masters/masters.module';
import { MediaModule } from './modules/media/media.module';
import { PeopleModule } from './modules/people/people.module';
import { ProductionModule } from './modules/production/production.module';
import { SettingsModule } from './modules/settings/settings.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : '.env',
      validate: validateEnv,
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    HealthModule,
    InwardModule,
    MastersModule,
    MediaModule,
    PeopleModule,
    ProductionModule,
    SettingsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
