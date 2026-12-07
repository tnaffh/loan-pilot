import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentKind, UserRole, type SessionUser } from '@loan-pilot/domain';
import { requireTenantId } from '../common/tenant';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { DocumentsService } from './documents.service';
import { documentUploadOptions } from './upload.config';

interface DocumentDto {
  id: string;
  kind: string;
  url: string;
  fileName: string;
  uploadedAt: string;
}

const DOCUMENT_KINDS = new Set<string>(Object.values(DocumentKind));

/** A client adds supporting documents to the application they just submitted. */
@Controller('applications')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post(':id/documents')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.Borrower)
  @UseInterceptors(FileInterceptor('file', documentUploadOptions))
  async upload(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('kind') kind: string,
    @CurrentUser() user: SessionUser,
  ): Promise<DocumentDto> {
    if (!file) {
      throw new BadRequestException('A file is required');
    }

    if (!DOCUMENT_KINDS.has(kind)) {
      throw new BadRequestException('Invalid document kind');
    }

    const document = await this.documents.createForApplication(
      requireTenantId(user),
      id,
      kind,
      file,
      user.id,
    );

    return {
      id: document.id,
      kind: document.kind,
      url: document.url,
      fileName: document.fileName,
      uploadedAt: document.uploadedAt.toISOString(),
    };
  }
}
