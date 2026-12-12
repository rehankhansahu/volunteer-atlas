import { closeRedis } from '../cache/redis.js';
import { closePool } from '../config/database.js';
import { startKafkaConsumers, stopKafkaConsumers } from './kafka.consumer.js';
import { disconnectKafkaProducer } from './kafka.producer.js';

async function runWorker(): Promise<void> {
  const consumer = await startKafkaConsumers();
  if (!consumer) {
    process.stdout.write('Kafka is not configured; worker exiting.\n');
    return;
  }

  process.stdout.write('Volunteer Atlas Kafka worker started.\n');

  const shutdown = async () => {
    await stopKafkaConsumers();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void runWorker();
