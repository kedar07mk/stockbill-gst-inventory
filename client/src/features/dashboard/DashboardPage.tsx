import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Package, Layers, TrendingUp, FileText, AlertTriangle, ShoppingCart, Truck, Activity } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { PageHeader } from '../../components/layout/PageHeader.js';
import { Card } from '../../components/ui/Card.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { ErrorState } from '../../components/ui/ErrorState.js';
import { formatINR, formatQty } from 'stockbill-shared';

export const DashboardPage: React.FC = () => {
  const [topSellingBy, setTopSellingBy] = useState<'qty' | 'value'>('qty');
  const [topStockedBy, setTopStockedBy] = useState<'qty' | 'value'>('qty');
  const navigate = useNavigate();

  const summaryQuery = useQuery({ queryKey: ['dashboard-summary'], queryFn: () => fetch('/api/dashboard/summary').then((r) => r.json()).then((j) => j.data) });
  const topSellingQuery = useQuery({ queryKey: ['top-selling', topSellingBy], queryFn: () => fetch(`/api/dashboard/top-selling?by=${topSellingBy}`).then((r) => r.json()).then((j) => j.data) });
  const topStockedQuery = useQuery({ queryKey: ['top-stocked', topStockedBy], queryFn: () => fetch(`/api/dashboard/top-stocked?by=${topStockedBy}`).then((r) => r.json()).then((j) => j.data) });
  const pendingQuery = useQuery({ queryKey: ['pending-actions'], queryFn: () => fetch('/api/dashboard/pending').then((r) => r.json()).then((j) => j.data) });
  const activitiesQuery = useQuery({ queryKey: ['activities'], queryFn: () => fetch('/api/dashboard/activities?limit=15').then((r) => r.json()).then((j) => j.data) });

  if (summaryQuery.isError) return <ErrorState message="Could not load dashboard summary." onRetry={() => summaryQuery.refetch()} />;

  return (
    <div>
      <PageHeader title="Dashboard" description="Overview of inventory, sales, purchases and stock health." />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <Card className="flex items-center p-6">
          <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mr-4"><Package className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Total Active Items</p>
            {summaryQuery.isLoading ? <Skeleton className="h-7 w-16 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900">{summaryQuery.data?.total_items}</h3>}
          </div>
        </Card>
        <Card className="flex items-center p-6">
          <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mr-4"><Layers className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Total Stock Value</p>
            {summaryQuery.isLoading ? <Skeleton className="h-7 w-24 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900">{formatINR(summaryQuery.data?.stock_value_paise || 0)}</h3>}
          </div>
        </Card>
        <Card className="flex items-center p-6">
          <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-2xl flex items-center justify-center mr-4"><TrendingUp className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Sales This Month</p>
            {summaryQuery.isLoading ? <Skeleton className="h-7 w-24 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900">{formatINR(summaryQuery.data?.sales_this_month_paise || 0)}</h3>}
          </div>
        </Card>
        <Card className="flex items-center p-6">
          <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mr-4"><FileText className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Receivables Outstanding</p>
            {summaryQuery.isLoading ? <Skeleton className="h-7 w-24 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900">{formatINR(summaryQuery.data?.receivables_outstanding_paise || 0)}</h3>}
          </div>
        </Card>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <Card title="Top Selling Items (Last 30 Days)" action={
            <div className="flex bg-slate-100 p-1 rounded-lg">
              <button onClick={() => setTopSellingBy('qty')} className={`px-3 py-1 text-xs font-medium rounded-md ${topSellingBy === 'qty' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>By Qty</button>
              <button onClick={() => setTopSellingBy('value')} className={`px-3 py-1 text-xs font-medium rounded-md ${topSellingBy === 'value' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>By Value</button>
            </div>
          }>
            {topSellingQuery.isLoading ? <Skeleton className="h-72 w-full" /> : topSellingQuery.data?.length === 0 ? <p className="text-sm text-slate-500 py-6 text-center">No sales recorded.</p> : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topSellingQuery.data} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" />
                    <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(val: any) => (topSellingBy === 'value' ? formatINR(val) : val)} />
                    <Bar dataKey={topSellingBy === 'qty' ? 'metric_qty' : 'metric_value'} fill="#3b82f6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
          <Card title="Top Stocked Items" action={
            <div className="flex bg-slate-100 p-1 rounded-lg">
              <button onClick={() => setTopStockedBy('qty')} className={`px-3 py-1 text-xs font-medium rounded-md ${topStockedBy === 'qty' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Quantity</button>
              <button onClick={() => setTopStockedBy('value')} className={`px-3 py-1 text-xs font-medium rounded-md ${topStockedBy === 'value' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Value</button>
            </div>
          }>
            {topStockedQuery.isLoading ? <Skeleton className="h-48 w-full" /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Item SKU & Name</th>
                      <th className="py-3 px-4">Current Stock</th>
                      <th className="py-3 px-4 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {topStockedQuery.data?.map((item: any) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4"><p className="font-semibold text-slate-800">{item.name}</p><p className="text-xs text-slate-500">{item.sku}</p></td>
                        <td className="py-3 px-4 font-medium text-slate-700">{formatQty(item.metric_qty, item.unit)}</td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900">{formatINR(item.metric_value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-8">
          <Card title="Pending Actions">
            {pendingQuery.isLoading ? <Skeleton className="h-48 w-full" /> : (
              <div className="space-y-4">
                <div onClick={() => navigate('/sales/orders?filter=to-be-invoiced')} className={`p-4 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${pendingQuery.data?.to_be_invoiced > 0 ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  <div className="flex items-center gap-3"><div className="p-2.5 rounded-lg bg-amber-200 text-amber-800"><ShoppingCart className="w-5 h-5" /></div><div><p className="font-semibold text-sm">To Be Invoiced</p><p className="text-xs opacity-80">Sales orders awaiting invoice</p></div></div>
                  <span className="text-xl font-bold">{pendingQuery.data?.to_be_invoiced}</span>
                </div>
                <div onClick={() => navigate('/purchases/orders?filter=to-be-received')} className={`p-4 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${pendingQuery.data?.to_be_received > 0 ? 'bg-blue-50 border-blue-200 text-blue-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  <div className="flex items-center gap-3"><div className="p-2.5 rounded-lg bg-blue-200 text-blue-800"><Truck className="w-5 h-5" /></div><div><p className="font-semibold text-sm">To Be Received</p><p className="text-xs opacity-80">Purchase orders awaiting receive</p></div></div>
                  <span className="text-xl font-bold">{pendingQuery.data?.to_be_received}</span>
                </div>
                <div onClick={() => navigate('/items?filter=low-stock')} className={`p-4 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${pendingQuery.data?.below_reorder > 0 ? 'bg-red-50 border-red-200 text-red-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  <div className="flex items-center gap-3"><div className="p-2.5 rounded-lg bg-red-200 text-red-800"><AlertTriangle className="w-5 h-5" /></div><div><p className="font-semibold text-sm">Below Reorder Level</p><p className="text-xs opacity-80">Items needing reorder</p></div></div>
                  <span className="text-xl font-bold">{pendingQuery.data?.below_reorder}</span>
                </div>
              </div>
            )}
          </Card>

          <Card title="Recent Activities">
            {activitiesQuery.isLoading ? <Skeleton className="h-64 w-full" /> : activitiesQuery.data?.length === 0 ? <p className="text-sm text-slate-500 py-6 text-center">No recent activities recorded.</p> : (
              <div className="space-y-4 max-h-[420px] overflow-y-auto pr-2">
                {activitiesQuery.data?.map((act: any) => (
                  <div key={act.id} className="flex items-start gap-3 pb-3 border-b border-slate-100 last:border-none last:pb-0">
                    <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0 mt-0.5"><Activity className="w-4 h-4" /></div>
                    <div className="flex-1 min-w-0"><p className="text-sm text-slate-800 font-medium truncate" title={act.summary}>{act.summary}</p><p className="text-xs text-slate-400 mt-0.5">{act.at}</p></div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
