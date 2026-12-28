import { removeStoredFiles } from '../../common/utils/uploaded-files.util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { access } from 'fs/promises';
import { resolve, sep } from 'path';

import { Task } from './entities/task.entity';
import { User } from '../users/entities/user.entity';
import { TaskCommentAttachment } from './entities/task-comment-attachment.entity';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AppErrors, AppException } from '../../common/exceptions/exception';
import { successResponse } from '../../common/response';
import { normalizeUploadedFileName } from '../../common/utils/file-name.util';

type UploadedTaskAttachmentFile = {
  originalname: string;
  filename: string;
  mimetype: string;
  size: number;
};

@Injectable()
export class TaskAttachmentsService {
  constructor(
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(TaskCommentAttachment)
    private readonly taskCommentAttachmentRepository: Repository<TaskCommentAttachment>,
  ) {}

  async createTaskAttachments(
    projectId: string,
    taskId: string,
    currentUser: AuthenticatedUser,
    files: UploadedTaskAttachmentFile[] = [],
  ) {
    if (!files.length) {
      throw new BadRequestException('Choose at least one file to attach');
    }

    const task = await this.taskRepository.findOne({
      where: {
        id: taskId,
        project: { id: projectId },
      },
      relations: {
        project: true,
      },
    });

    if (!task) {
      throw AppErrors.task.taskNotFound();
    }

    const user = await this.userRepository.findOne({
      where: { id: currentUser.id },
    });

    if (!user) {
      throw AppErrors.auth.userNotFound();
    }

    if (!user.isActive) {
      throw AppErrors.auth.accountDisabled();
    }

    try {
      const attachments = files.map((file) =>
        this.taskCommentAttachmentRepository.create({
          task,
          comment: null,
          uploadedBy: user,
          fileName: normalizeUploadedFileName(file.originalname),
          fileUrl: `/uploads/task-attachments/${file.filename}`,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        }),
      );

      const savedAttachments = await this.taskCommentAttachmentRepository.save(attachments);

      return successResponse({
        message: 'Files attached',
        data: savedAttachments.map((attachment) =>
          this.toAttachmentResponse(attachment, projectId, taskId),
        ),
      });
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }

      console.error('TASK_ATTACHMENT_CREATE_ERROR:', error);
      throw AppErrors.common.internalServerError('Unable to attach the files').causedBy(error);
    }
  }

  async getTaskAttachments(projectId: string, taskId: string) {
    const task = await this.taskRepository.findOne({
      where: {
        id: taskId,
        project: { id: projectId },
      },
    });

    if (!task) {
      throw AppErrors.task.taskNotFound();
    }

    const attachments = await this.taskCommentAttachmentRepository.find({
      where: {
        task: { id: taskId },
        comment: IsNull(),
      },
      relations: {
        uploadedBy: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return successResponse({
      message: 'Attachments loaded',
      data: attachments.map((attachment) =>
        this.toAttachmentResponse(attachment, projectId, taskId),
      ),
    });
  }

  async deleteTaskAttachment(projectId: string, taskId: string, attachmentId: string) {
    const attachment = await this.taskCommentAttachmentRepository.findOne({
      where: {
        id: attachmentId,
        task: {
          id: taskId,
          project: { id: projectId },
        },
        comment: IsNull(),
      },
      relations: {
        task: {
          project: true,
        },
      },
    });

    if (!attachment) {
      throw AppErrors.common.notFound('Attachment not found');
    }

    try {
      await this.taskCommentAttachmentRepository.remove(attachment);
      await removeStoredFiles([attachment.fileUrl]);

      return successResponse({
        message: 'Attachment deleted',
        data: {
          id: attachmentId,
        },
      });
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }

      console.error('TASK_ATTACHMENT_DELETE_ERROR:', error);
      throw AppErrors.common.internalServerError('Unable to delete the attachment').causedBy(error);
    }
  }

  async getAttachmentFile(projectId: string, taskId: string, attachmentId: string) {
    const attachment = await this.taskCommentAttachmentRepository.findOne({
      where: {
        id: attachmentId,
        task: {
          id: taskId,
          project: { id: projectId },
        },
      },
    });

    if (!attachment) {
      throw AppErrors.common.notFound('Attachment not found');
    }

    const uploadsRoot = resolve(process.cwd(), 'uploads');
    const physicalPath = resolve(process.cwd(), attachment.fileUrl.replace(/^\//, ''));
    if (!physicalPath.startsWith(`${uploadsRoot}${sep}`)) {
      throw AppErrors.common.notFound('The attachment path is not valid');
    }

    try {
      await access(physicalPath);
    } catch {
      throw AppErrors.common.notFound('The attached file no longer exists');
    }

    return {
      physicalPath,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: Number(attachment.sizeBytes || 0),
    };
  }

  private toAttachmentResponse(
    attachment: TaskCommentAttachment,
    projectId: string,
    taskId: string,
  ) {
    return {
      id: attachment.id,
      fileName: attachment.fileName,
      fileUrl: this.getDownloadUrl(projectId, taskId, attachment.id),
      mimeType: attachment.mimeType,
      sizeBytes: Number(attachment.sizeBytes || 0),
      createdAt: attachment.createdAt,
      uploadedBy: attachment.uploadedBy
        ? {
            id: attachment.uploadedBy.id,
            email: attachment.uploadedBy.email,
            username: attachment.uploadedBy.username,
            fullName: attachment.uploadedBy.fullName,
            avatarUrl: attachment.uploadedBy.avatarUrl,
          }
        : null,
    };
  }

  private getDownloadUrl(projectId: string, taskId: string, attachmentId: string) {
    return `/api/v1/projects/${projectId}/tasks/${taskId}/attachments/${attachmentId}/download`;
  }
}
