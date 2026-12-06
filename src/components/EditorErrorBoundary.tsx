import React from 'react';
import { asyncLoadDocumentContent } from '../utils/indexedDbStorage';

interface EditorErrorBoundaryProps {
  children: React.ReactNode;
}

interface EditorErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isExportingDraft: boolean;
  recoveryNotice: string | null;
}

export class EditorErrorBoundary extends React.Component<
  EditorErrorBoundaryProps,
  EditorErrorBoundaryState
> {
  constructor(props: EditorErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isExportingDraft: false,
      recoveryNotice: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<EditorErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected editor rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('EditorErrorBoundary caught an error:', error);
  }

  private handleDownloadLocalDraft = async () => {
    this.setState({ isExportingDraft: true, recoveryNotice: null });
    try {
      let draftHtml = '';
      try {
        draftHtml = (await asyncLoadDocumentContent()) || '';
      } catch {
        // Fallback to localStorage snapshot
      }
      if (!draftHtml) {
        try {
          draftHtml = localStorage.getItem('wordpad_document_content') || '';
        } catch {
          // ignore
        }
      }
      if (!draftHtml || draftHtml.trim() === '') {
        this.setState({
          isExportingDraft: false,
          recoveryNotice: 'No saved local draft was found in IndexedDB or localStorage.',
        });
        return;
      }

      const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Recovered Local Draft</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:850px;margin:40px auto;padding:24px;line-height:1.6;color:#111827;}</style>
</head>
<body>
${draftHtml}
</body>
</html>`;

      const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `recovered-draft-${new Date().toISOString().slice(0, 10)}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);

      this.setState({
        isExportingDraft: false,
        recoveryNotice: 'Local draft downloaded safely as HTML.',
      });
    } catch {
      this.setState({
        isExportingDraft: false,
        recoveryNotice: 'Could not read local draft storage.',
      });
    }
  };

  private handleRetryRender = () => {
    this.setState({ hasError: false, errorMessage: '', recoveryNotice: null });
  };

  private handleReloadPreserveDraft = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex-1 flex items-center justify-center bg-slate-100 p-6 text-slate-800">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center font-bold text-lg shrink-0">
              !
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Editor Workspace Recovery
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                An unexpected error occurred while rendering the document workspace. Your locally saved draft remains safe on this device.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] font-mono text-slate-700 break-words">
              {this.state.errorMessage}
            </div>
          )}

          {this.state.recoveryNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-xs text-emerald-800">
              {this.state.recoveryNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={this.handleDownloadLocalDraft}
              disabled={this.state.isExportingDraft}
              className="px-4 py-2 bg-[#185abd] hover:bg-[#12448f] disabled:opacity-60 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs"
            >
              {this.state.isExportingDraft ? 'Recovering Draft...' : 'Download Local Draft (.html)'}
            </button>
            <button
              type="button"
              onClick={this.handleRetryRender}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Retry Editor View
            </button>
            <button
              type="button"
              onClick={this.handleReloadPreserveDraft}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
