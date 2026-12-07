import mongoose, { Schema, Document } from 'mongoose';
import { ProjectBlueprint } from '../types/index';

export type ReportStatus = 'generating' | 'completed' | 'failed';
export type ReportNotificationStatus = 'pending' | 'sent' | 'failed';

export interface IReportDocument extends Document {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  status: ReportStatus;
  completedAt?: Date | null;
  idempotencyKey?: string | null;
  notificationStatus: ReportNotificationStatus;
  notificationSentAt?: Date | null;
  notificationAttempts: number;
  notificationError?: string | null;
  blueprint: ProjectBlueprint;
  createdAt: Date;
  updatedAt: Date;
}

const ReportSchema = new Schema<IReportDocument>(
  {
    id: { type: String, required: true, unique: true, index: true },
    projectId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['generating', 'completed', 'failed'],
      default: 'generating',
      index: true,
    },
    completedAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: null },
    notificationStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
      index: true,
    },
    notificationSentAt: { type: Date, default: null },
    notificationAttempts: { type: Number, default: 0 },
    notificationError: { type: String, default: null },
    blueprint: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

ReportSchema.index({ userId: 1, createdAt: -1 });
ReportSchema.index({ projectId: 1, createdAt: -1 });
ReportSchema.index(
  { userId: 1, projectId: 1, idempotencyKey: 1 },
  { sparse: true, unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const ReportModel =
  mongoose.models.Report || mongoose.model<IReportDocument>('Report', ReportSchema);
