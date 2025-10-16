import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

export async function connectDatabase() {
  try {
    await prisma.$connect();
    console.log('✅ Database connected successfully');
  } catch (error: any) {
    // If database doesn't exist, try to create it
    if (error.code === 'P1003') {
      console.log('📊 Database does not exist, attempting to create...');
      await createDatabaseIfNotExists();
      
      // Try connecting again
      try {
        await prisma.$connect();
        console.log('✅ Database created and connected successfully');
      } catch (retryError) {
        console.error('❌ Database connection failed after creation:', retryError);
        process.exit(1);
      }
    } else {
      console.error('❌ Database connection failed:', error);
      process.exit(1);
    }
  }
}

async function createDatabaseIfNotExists() {
  const { Client } = require('pg');
  const databaseUrl = process.env.DATABASE_URL;
  
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not defined');
  }

  // Parse database URL to get connection details
  const url = new URL(databaseUrl);
  const dbName = url.pathname.slice(1); // Remove leading slash
  const baseUrl = `${url.protocol}//${url.username}:${url.password}@${url.host}:${url.port}/postgres`;

  const client = new Client(baseUrl);
  
  try {
    await client.connect();
    
    // Check if database exists
    const result = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    
    if (result.rows.length === 0) {
      console.log(`Creating database: ${dbName}`);
      await client.query(`CREATE DATABASE "${dbName}"`);
      console.log(`✅ Database ${dbName} created successfully`);
    } else {
      console.log(`Database ${dbName} already exists`);
    }
  } finally {
    await client.end();
  }
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
  console.log('Database disconnected');
}
