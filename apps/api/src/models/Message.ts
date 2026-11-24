import { Schema, model, Types } from 'mongoose';

export interface IToolCallRecord {
  name: string;
  args?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
}

export interface IMessage {
  conversationId: Types.ObjectId;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: IToolCallRecord[];
  createdAt: Date;
}

const ToolCallRecordSchema = new Schema<IToolCallRecord>(
  {
    name: { type: String, required: true },
    args: { type: Schema.Types.Mixed },
    result: { type: Schema.Types.Mixed },
    error: { type: String },
  },
  { _id: false },
);

const MessageSchema = new Schema<IMessage>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    toolCalls: { type: [ToolCallRecordSchema], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

MessageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = model<IMessage>('Message', MessageSchema);
