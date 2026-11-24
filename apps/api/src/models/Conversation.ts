import { Schema, model } from 'mongoose';

export interface IConversation {
  userId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    userId: { type: String, required: true, default: 'single-user', index: true },
    title: { type: String, default: 'Coach Chat' },
  },
  { timestamps: true },
);

ConversationSchema.index({ userId: 1, updatedAt: -1 });

export const Conversation = model<IConversation>('Conversation', ConversationSchema);
