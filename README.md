# StockBill — Industrial Inventory & GST Invoicing App

Offline-first Inventory + GST Invoicing app for industrial businesses, running on Windows with Node.js and SQLite.

## How to Run

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Reset Database & Seed Realistic Data**:
   ```bash
   npm run db:reset
   ```
3. **Run Development Servers (API + Client)**:
   ```bash
   npm run dev
   ```
   - Client: http://localhost:5173
   - Server: http://localhost:3001
4. **Run Tests & Verify Stock**:
   ```bash
   npm test
   npm run verify:stock
   ```
