import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { BoardGateway } from './board.gateway';

@Module({
  imports: [ProjectsModule],
  providers: [BoardGateway],
  exports: [BoardGateway],
})
export class RealtimeModule {}
