import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectToDatabase(): Promise<void> {
  await mongoose.connect(env.mongoUri);
  console.info('Connected to MongoDB');
  await warnIfTransactionsUnsupported();
}

// Email verification and password reset use MongoDB transactions, which only
// work on a replica set or sharded cluster (MongoDB Atlas is always fine).
async function warnIfTransactionsUnsupported(): Promise<void> {
  try {
    const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
    if (hello && !hello.setName && hello.msg !== 'isdbgrid') {
      console.warn(
        'MongoDB is not running as a replica set. Email verification and password reset ' +
          'need transactions and will fail. Start mongod with --replSet rs0 and run rs.initiate(), ' +
          'or use MongoDB Atlas.',
      );
    }
  } catch {
    // The check is advisory only; never block startup because of it.
  }
}
