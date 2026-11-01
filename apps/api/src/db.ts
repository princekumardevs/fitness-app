import mongoose from 'mongoose';

export async function connectDb(uri?: string): Promise<void> {
  const target = uri ?? process.env['MONGODB_URI'];
  if (!target) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(target);
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export { mongoose };
