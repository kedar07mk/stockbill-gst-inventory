import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from './components/layout/AppShell.js';
import { DashboardPage } from './features/dashboard/DashboardPage.js';
import { PlaceholderPage } from './features/PlaceholderPage.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="items" element={<PlaceholderPage moduleName="Items" />} />
            <Route path="adjustments" element={<PlaceholderPage moduleName="Stock Adjustments" />} />
            <Route path="vendors" element={<PlaceholderPage moduleName="Vendors" />} />
            <Route path="purchases/orders" element={<PlaceholderPage moduleName="Purchase Orders" />} />
            <Route path="purchases/receives" element={<PlaceholderPage moduleName="Purchase Receives" />} />
            <Route path="purchases/bills" element={<PlaceholderPage moduleName="Vendor Bills" />} />
            <Route path="purchases/payments" element={<PlaceholderPage moduleName="Payments Made" />} />
            <Route path="customers" element={<PlaceholderPage moduleName="Customers" />} />
            <Route path="sales/orders" element={<PlaceholderPage moduleName="Sales Orders" />} />
            <Route path="sales/invoices" element={<PlaceholderPage moduleName="Invoices" />} />
            <Route path="sales/payments" element={<PlaceholderPage moduleName="Payments Received" />} />
            <Route path="reports" element={<PlaceholderPage moduleName="Reports" />} />
            <Route path="settings" element={<PlaceholderPage moduleName="Settings" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
