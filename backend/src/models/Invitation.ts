import mongoose, { Schema, Document } from 'mongoose';

export type InvitationRole = 'editor' | 'viewer';
export type InvitationStatus = 'pending' | 'accepted' | 'rejected' | 'expired' | 'revoked';

export interface IInvitationDocument extends Document {
  id: string;
  projectId: string;
  projectName: string;
  inviterId: string;
  inviterName: string;
  inviteeEmail: string;
  role: InvitationRole;
  tokenHash: string;
  status: InvitationStatus;
  expiresAt: Date;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const InvitationSchema = new Schema<IInvitationDocument>(
  {
    id: { type: String, required: true, unique: true, index: true },
    projectId: { type: String, required: true, index: true },
    projectName: { type: String, required: true },
    inviterId: { type: String, required: true, index: true },
    inviterName: { type: String, required: true },
    inviteeEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    role: { type: String, enum: ['editor', 'viewer'], default: 'editor' },
    tokenHash: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired', 'revoked'],
      default: 'pending',
      index: true,
    },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Prevent multiple simultaneous active pending invitations for the same project and email
InvitationSchema.index(
  { projectId: 1, inviteeEmail: 1, status: 1 },
  { partialFilterExpression: { status: 'pending' }, unique: true }
);

export const InvitationModel =
  mongoose.models.Invitation || mongoose.model<IInvitationDocument>('Invitation', InvitationSchema);
