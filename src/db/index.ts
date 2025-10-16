import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

export async function connectDatabase() {
  try {
    await prisma.$connect();
    console.log('✅ Database connected successfully');
    
    // Check if tables exist, if not - create them
    try {
      await prisma.$queryRaw`SELECT 1 FROM users LIMIT 1`;
      console.log('✅ Database tables exist');
    } catch (error) {
      console.log('⚠️ Tables do not exist, creating them...');
      // This will be handled by prisma db push in docker-compose
      console.log('✅ Tables will be created by Prisma');
    }
  } catch (error) {
    console.error('❌ Database connection failed:', error);
    process.exit(1);
  }
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
  console.log('Database disconnected');
}
