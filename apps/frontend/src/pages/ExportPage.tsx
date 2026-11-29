import { ClipboardCopy, Download, Eye } from "lucide-react";

/**
 * Formats offered by the interface for exporting and previewing data.
 *
 * @typedef {"markdown" | "advancedMarkdown" | "json"} ExportKind
 */
export type ExportKind = "markdown" | "advancedMarkdown" | "json";
/** ZIP export variants that include binary comment attachments. */
export type ZipExportKind = "advancedMarkdown" | "json";

/**
 * Labels and handlers for one export format card.
 *
 * @typedef {Object} ExportFormatCardProps
 * @property {string} title - Card title.
 * @property {string} description - Format description.
 * @property {string} downloadLabel - Label for the download button.
 * @property {string} copyLabel - Label for the copy button.
 * @property {string} previewLabel - Label for the preview button.
 * @property onDownload - Downloads data in the selected format.
 * @property onCopy - Copies data to the clipboard.
 * @property onPreview - Opens a data preview.
 * @property zipLabel - Optional label for a ZIP download action.
 * @property onZipExport - Optional callback for a ZIP download action.
 * @property zipExportPending - Whether ZIP generation is currently running.
 */
type ExportFormatCardProps = {
  title: string;

  description: string;

  downloadLabel: string;

  copyLabel: string;

  previewLabel: string;

  onDownload: () => void;

  onCopy: () => void;

  onPreview: () => void;

  zipLabel?: string;

  onZipExport?: () => void;

  zipExportPending?: boolean;
};

/**
 * Renders the available actions for one export format.
 *
 * @param {ExportFormatCardProps} parameter1
 */
const ExportFormatCard = ({
  title,
  description,
  downloadLabel,
  copyLabel,
  previewLabel,
  onDownload,
  onCopy,
  onPreview,
  zipLabel,
  onZipExport,
  zipExportPending = false,
}: ExportFormatCardProps) => (
  <section className="card export-format-card" aria-label={`${title} export`}>
    <div>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
    <div className="export-format-actions">
      <button type="button" className="btn-primary" onClick={onDownload}>
        <Download size={16} aria-hidden="true" />
        {downloadLabel}
      </button>
      <button type="button" onClick={onCopy}>
        <ClipboardCopy size={16} aria-hidden="true" />
        {copyLabel}
      </button>
      <button type="button" onClick={onPreview}>
        <Eye size={16} aria-hidden="true" />
        {previewLabel}
      </button>
      {zipLabel !== undefined && onZipExport !== undefined ? (
        <button type="button" disabled={zipExportPending} onClick={onZipExport}>
          <Download size={16} aria-hidden="true" />
          {zipExportPending ? "Preparing ZIP…" : zipLabel}
        </button>
      ) : null}
    </div>
  </section>
);

/**
 * Copy status and actions for exporting all data.
 *
 * @typedef {Object} ExportPageProps
 * @property {string} copyStatus - Result of the most recent copy operation.
 * @property onExport - Starts the data export.
 * @property onCopy - Copies the export to the clipboard.
 * @property onPreview - Shows an export preview.
 */
export type ExportPageProps = {
  copyStatus: string;

  onExport: (kind: ExportKind) => void;

  onCopy: (kind: ExportKind) => void;

  onPreview: (kind: ExportKind) => void;

  onZipExport: (kind: ZipExportKind) => void;

  zipExportPending: boolean;
};

/**
 * Shows available full export formats and their actions.
 *
 * @param {ExportPageProps} parameter1
 */
export const ExportPage = ({
  copyStatus,
  onExport,
  onCopy,
  onPreview,
  onZipExport,
  zipExportPending,
}: ExportPageProps) => (
  <section className="export-page" aria-label="Export data">
    <ExportFormatCard
      title="Markdown"
      description="Human-readable task lists organized by Inbox, projects, and sections."
      downloadLabel="Export all markdown"
      copyLabel="Copy all markdown"
      previewLabel="Preview all markdown"
      onDownload={() => onExport("markdown")}
      onCopy={() => onCopy("markdown")}
      onPreview={() => onPreview("markdown")}
    />
    <ExportFormatCard
      title="Advanced markdown"
      description="Includes task descriptions, due dates, labels, comments, and Inbox and project descriptions."
      downloadLabel="Export all advanced markdown"
      copyLabel="Copy all advanced markdown"
      previewLabel="Preview all advanced markdown"
      onDownload={() => onExport("advancedMarkdown")}
      onCopy={() => onCopy("advancedMarkdown")}
      onPreview={() => onPreview("advancedMarkdown")}
      zipLabel="Export all advanced markdown with attachments (ZIP)"
      onZipExport={() => onZipExport("advancedMarkdown")}
      zipExportPending={zipExportPending}
    />
    <ExportFormatCard
      title="JSON"
      description="Complete structured data, including descriptions, dates, sections, task hierarchy, labels, comments, and archived projects."
      downloadLabel="Export all JSON"
      copyLabel="Copy all JSON"
      previewLabel="Preview all JSON"
      onDownload={() => onExport("json")}
      onCopy={() => onCopy("json")}
      onPreview={() => onPreview("json")}
      zipLabel="Export all JSON with attachments (ZIP)"
      onZipExport={() => onZipExport("json")}
      zipExportPending={zipExportPending}
    />
    {copyStatus.length > 0 ? (
      <p className="muted" role="status">
        {copyStatus}
      </p>
    ) : null}
  </section>
);
