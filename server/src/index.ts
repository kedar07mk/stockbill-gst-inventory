import express from 'express';
import cors from 'cors';
import { requestLogger } from './middleware/logger.middleware.js';
import { errorHandler } from './middleware/error.middleware.js';
import apiRoutes from './routes/api.routes.js';
import { runMigrations } from './db/migrate.js';

const app = express();
const PORT = 3001;

// Ensure migrations run on boot
runMigrations();

app.use(cors());
app.use(express.json());
app.use(requestLogger);

app.use('/api', apiRoutes);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`StockBill server running on http://localhost:${PORT}`);
});
