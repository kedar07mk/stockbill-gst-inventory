import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Building2, ChevronDown } from 'lucide-react';
import { Badge } from '../ui/Badge.js';

interface TopBarProps {
  onQuickCreate: (type: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onQuickCreate }) => {
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const navigate = useNavigate();

  const quickCreateOptions = [
    { label: 'New Item', type: 'item' },
    { label: 'Stock Adjustment', type: 'adjustment' },
    { label: 'New Vendor', type: 'vendor' },
    { label: 'Purchase Order', type: 'po' },
    { label: 'New Customer', type: 'customer' },
    { label: 'Sales Order', type: 'so' },
    { label: 'Invoice', type: 'invoice' },
  ];

  return (
    <header className="bg-white border-b border-slate-200 h-16 px-6 flex items-center justify-between sticky top-0 z-30 shadow-sm">
      <div className="relative w-96">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
          <Search className="w-4 h-4" />
        </div>
        <input
          id="global-search-input"
          type="text"
          placeholder="Search items, customers... (Press '/' to focus)"
          className="w-full pl-10 pr-4 py-2 bg-slate-100 border border-transparent rounded-xl text-sm focus:bg-white focus:border-brand-500 transition-colors"
        />
      </div>

      <div className="flex items-center gap-4">
        <div className="relative">
          <button
            onClick={() => setShowQuickMenu(!showQuickMenu)}
            className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-medium px-4 py-2 rounded-xl transition-colors min-h-[44px]"
          >
            <Plus className="w-5 h-5" />
            <span>Quick Create</span>
            <ChevronDown className="w-4 h-4 ml-1" />
          </button>

          {showQuickMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
              <div className="px-4 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Create New (Ctrl+K)
              </div>
              {quickCreateOptions.map((opt, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setShowQuickMenu(false);
                    onQuickCreate(opt.type);
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pl-4 border-l border-slate-200">
          <div className="w-9 h-9 bg-slate-100 rounded-full flex items-center justify-center text-slate-700 font-bold">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="hidden md:block text-left">
            <p className="text-sm font-semibold text-slate-800 leading-tight">Shree Ganesh Supplies</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Badge variant="success">FY 26-27</Badge>
              <span className="text-xs text-slate-400">KA (29)</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
