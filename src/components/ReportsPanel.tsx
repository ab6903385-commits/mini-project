import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadAuthenticatedFile } from '../lib/download.ts';

type ReportType = 'departments' | 'faculty' | 'classrooms' | 'conflicts';

interface ReportPayload {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

interface ReportsPanelProps {
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({ onToast }) => {
  const [reportType, setReportType] = useState<ReportType>('departments');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    authFetch(`/api/reports/summary?type=${reportType}`)
      .then((r) => r.json())
      .then((data: ReportPayload) => setReport(data))
      .catch(() => onToast('Failed to load report.', 'error'))
      .finally(() => setLoading(false));
  }, [reportType]);

  const exportPdf = async () => {
    try {
      await downloadAuthenticatedFile(
        `/api/reports/export/pdf?type=${reportType}`,
        `unischedule-${reportType}-report.pdf`
      );
      onToast('Report PDF downloaded.');
    } catch {
      onToast('PDF download failed.', 'error');
    }
  };

  const exportExcel = async () => {
    try {
      await downloadAuthenticatedFile(
        `/api/reports/export/excel?type=${reportType}`,
        `unischedule-${reportType}-report.xlsx`
      );
      onToast('Report Excel downloaded.');
    } catch {
      onToast('Excel download failed.', 'error');
    }
  };

  const reportTabs: Array<{ id: ReportType; label: string }> = [
    { id: 'departments', label: 'Department Summary' },
    { id: 'faculty', label: 'Faculty Workload' },
    { id: 'classrooms', label: 'Classroom Utilization' },
    { id: 'conflicts', label: 'Conflict Audit' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Reports & Analytics
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Generate department, faculty workload, classroom occupancy, and conflict audit reports in PDF or Excel format.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={exportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export PDF
          </button>
          <button
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#16A34A] hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {reportTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setReportType(t.id)}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              reportType === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            {report?.title ?? 'Loading report...'}
          </h2>
        </div>

        <div className="overflow-x-auto">
          {loading || !report ? (
            <div className="p-8 text-center text-sm text-slate-400">Generating report...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  {report.headers.map((h) => (
                    <th key={h} className="py-3 px-4 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((val, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-3 px-4 text-slate-700 tabular-nums whitespace-nowrap"
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
