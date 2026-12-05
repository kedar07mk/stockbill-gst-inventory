import React, { useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar.js';
import { TopBar } from './TopBar.js';

export const AppShell: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const navigate = useNavigate();

  const handleQuickCreate = (type: string) => {
    switch (type) {
      case 'item':
        navigate('/items');
        break;
      case 'adjustment':
        navigate('/adjustments');
        break;
      case 'vendor':
        navigate('/vendors');
        break;
      case 'po':
        navigate('/purchases/orders');
        break;
      case 'customer':
        navigate('/customers');
        break;
      case 'so':
        navigate('/sales/orders');
        break;
      case 'invoice':
        navigate('/sales/invoices');
        break;
      default:
        break;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar onQuickCreate={handleQuickCreate} />
        <main className="flex-1 overflow-y-auto p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
