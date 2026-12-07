import mongoose, { Schema, Document } from 'mongoose';

export interface IEmailLogDocument extends Document {
  templateName: string;
  recipientMasked: string;
  status: 'accepted' | 'failed' | 'skipped_unconfigured' | 'deduplicated';
  attempts: number;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  provider: string;
  createdAt: Date;
}

const EmailLogSchema = new Schema<IEmailLogDocument>(
  {
    templateName: { type: String, required: true, index: true },
    recipientMasked: { type: String, required: true },
    status: {
      type: String,
      enum: ['accepted', 'failed', 'skipped_unconfigured', 'deduplicated'],
      required: true,
      index: true,
    },
    attempts: { type: Number, default: 1 },
    messageId: { type: String, default: null },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    provider: { type: String, default: 'smtp' },
  },
  { timestamps: true }
);

export const EmailLogModel = mongoose.models.EmailLog || mongoose.model<IEmailLogDocument>('EmailLog', EmailLogSchema);
