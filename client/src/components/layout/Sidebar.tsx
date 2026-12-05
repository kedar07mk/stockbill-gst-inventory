import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ArrowLeftRight,
  ShoppingCart,
  Truck,
  FileText,
  Receipt,
  CreditCard,
  Users,
  Building2,
  FileBarChart,
  Settings,
  ChevronLeft,
  ChevronRight,
  Search,
  Plus,
  Boxes,
} from 'lucide-react';

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: (c: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed, setCollapsed }) => {
  const navItems = [
    { label: 'Home', path: '/', icon: LayoutDashboard },
    {
      label: 'Items',
      icon: Package,
      children: [
        { label: 'Items List', path: '/items' },
        { label: 'Stock Adjustments', path: '/adjustments' },
      ],
    },
    {
      label: 'Purchases',
      icon: Truck,
      children: [
        { label: 'Vendors', path: '/vendors' },
        { label: 'Purchase Orders', path: '/purchases/orders' },
        { label: 'Purchase Receives', path: '/purchases/receives' },
        { label: 'Vendor Bills', path: '/purchases/bills' },
        { label: 'Payments Made', path: '/purchases/payments' },
      ],
    },
    {
      label: 'Sales',
      icon: ShoppingCart,
      children: [
        { label: 'Customers', path: '/customers' },
        { label: 'Sales Orders', path: '/sales/orders' },
        { label: 'Invoices', path: '/sales/invoices' },
        { label: 'Payments Received', path: '/sales/payments' },
      ],
    },
    { label: 'Reports', path: '/reports', icon: FileBarChart },
    { label: 'Settings', path: '/settings', icon: Settings },
  ];

  return (
    <aside
      className={`bg-slate-900 text-slate-300 transition-all duration-300 flex flex-col border-r border-slate-800 ${
        collapsed ? 'w-20' : 'w-64'
      }`}
    >
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        {!collapsed && (
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 bg-brand-600 rounded-xl flex items-center justify-center text-white font-bold flex-shrink-0">
              <Boxes className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-bold text-white text-base truncate">StockBill</h1>
              <p className="text-xs text-slate-400">Industrial Inventory</p>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="mx-auto w-10 h-10 bg-brand-600 rounded-xl flex items-center justify-center text-white font-bold">
            <Boxes className="w-6 h-6" />
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors"
        >
          {collapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-4 space-y-6">
        {navItems.map((item, idx) => (
          <div key={idx}>
            {item.path ? (
              <NavLink
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium transition-colors ${
                    isActive
                      ? 'bg-brand-600 text-white shadow-md'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            ) : (
              <div>
                {!collapsed && (
                  <div className="px-3 mb-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {item.label}
                  </div>
                )}
                <div className="space-y-1">
                  {item.children?.map((child, cIdx) => (
                    <NavLink
                      key={cIdx}
                      to={child.path}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-brand-600 text-white shadow-md'
                            : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                        }`
                      }
                    >
                      {!collapsed && <span className="truncate">{child.label}</span>}
                    </NavLink>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
          <p className="font-medium text-slate-300">Shree Ganesh Supplies</p>
          <p>FY 26-27 · Karnataka (29)</p>
        </div>
      )}
    </aside>
  );
};
