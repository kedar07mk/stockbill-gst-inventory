import React from 'react';
import { PageHeader } from '../components/layout/PageHeader';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';

interface PlaceholderPageProps {
  moduleName: string;
}

export const PlaceholderPage: React.FC<PlaceholderPageProps> = ({ moduleName }) => {
  return (
    <div>
      <PageHeader title={moduleName} description="This module is coming in a future phase of StockBill." />
      <Card>
        <div className="py-12 text-center">
          <h3 className="text-lg font-semibold text-slate-800 mb-2">{moduleName} Module</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
            Full operational workflows, document forms, and printable views for {moduleName.toLowerCase()} will be built in Phase 2+.
          </p>
          <Button onClick={() => window.history.back()} variant="outline">
            Go Back
          </Button>
        </div>
      </Card>
    </div>
  );
};
