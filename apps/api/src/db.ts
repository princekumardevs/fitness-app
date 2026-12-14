import mongoose from 'mongoose';

// Driver messages, stacks and nested causes can contain the connection URI.
// Emit only known categories, even for malformed configuration.
export function databaseErrorSummary(error: unknown): string {
  if (error instanceof Error) {
    if ('code' in error && error.code === 18) return 'MongoDB authentication failed';
    if ('code' in error && error.code === 11000) return 'Duplicate database key';
    switch (error.name) {
      case 'MongoParseError':
        return 'Invalid MongoDB connection configuration';
      case 'MongoServerSelectionError':
      case 'MongooseServerSelectionError':
        return 'MongoDB server selection failed';
      case 'MongoNetworkError':
      case 'MongoNetworkTimeoutError':
        return 'MongoDB network failure';
      case 'ValidationError':
        return 'Database validation failed';
    }
  }
  return 'Unexpected error (details withheld)';
}

export async function connectDb(uri?: string): Promise<void> {
  const target = uri ?? process.env['MONGODB_URI'];
  if (!target) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(target);
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export { mongoose };
