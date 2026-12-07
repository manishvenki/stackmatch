import mongoose, { Schema, Document } from 'mongoose';
import { UserOnboardingData } from '../types/index';

export interface IUserDocument extends Document {
  name: string;
  username?: string;
  email: string;
  passwordHash: string;
  role: string;
  emailVerified: boolean;
  emailVerifiedAt?: Date | null;
  verificationTokenHash?: string | null;
  verificationTokenExpiresAt?: Date | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  tokenVersion: number;
  lastEmailSentAt?: Date | null;
  emailDeliveryStatus: 'pending' | 'sent' | 'failed' | 'unconfigured';
  onboardingCompleted: boolean;
  onboardingResponses?: UserOnboardingData;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUserDocument>(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, trim: true, default: '' },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, default: 'user' },
    emailVerified: { type: Boolean, default: false, index: true },
    emailVerifiedAt: { type: Date, default: null },
    verificationTokenHash: { type: String, default: null, index: true },
    verificationTokenExpiresAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null, index: true },
    passwordResetExpiresAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 },
    lastEmailSentAt: { type: Date, default: null },
    emailDeliveryStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'unconfigured'],
      default: 'pending',
    },
    onboardingCompleted: { type: Boolean, default: false },
    onboardingResponses: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model<IUserDocument>('User', UserSchema);
