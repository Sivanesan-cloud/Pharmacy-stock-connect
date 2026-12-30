import * as reportService from '../services/reportService.js';
import asyncHandler from '../utils/asyncHandler.js';
import { toCsv } from '../utils/csv.js';

const sendResult = (req, res, filename, headers, rows, jsonData) => {
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(toCsv(headers, rows));
  }
  return res.json({ success: true, data: jsonData });
};

export const sales = asyncHandler(async (req, res) => {
  const data = await reportService.salesReport(req.user, req.query);
  return sendResult(
    req,
    res,
    'sales-report.csv',
    [
      { label: 'Period', key: 'period' },
      { label: 'Invoices', key: 'invoiceCount' },
      { label: 'Taxable (paise)', key: 'taxablePaise' },
      { label: 'GST (paise)', key: 'gstPaise' },
      { label: 'Grand Total (paise)', key: 'grandTotalPaise' },
    ],
    data.byPeriod,
    data
  );
});

export const gst = asyncHandler(async (req, res) => {
  const data = await reportService.gstReport(req.user, req.query);
  return sendResult(
    req,
    res,
    'gst-report.csv',
    [
      { label: 'GST Rate (%)', key: 'gstRatePercent' },
      { label: 'Taxable (paise)', key: 'taxablePaise' },
      { label: 'CGST (paise)', key: 'cgstPaise' },
      { label: 'SGST (paise)', key: 'sgstPaise' },
      { label: 'Total GST (paise)', key: 'totalGstPaise' },
      { label: 'Total (paise)', key: 'lineTotalPaise' },
    ],
    data.byRate,
    data
  );
});

export const medicineMovement = asyncHandler(async (req, res) => {
  const data = await reportService.medicineMovementReport(req.user, req.query);
  const rows = [
    ...data.topSelling.map((r) => ({ bucket: 'top_selling', ...r })),
    ...data.slowMoving.map((r) => ({ bucket: 'slow_moving', ...r })),
  ];
  return sendResult(
    req,
    res,
    'medicine-movement-report.csv',
    [
      { label: 'Category', key: 'bucket' },
      { label: 'Medicine', key: 'medicineName' },
      { label: 'Quantity Sold', key: 'quantitySold' },
      { label: 'Revenue (paise)', key: 'revenuePaise' },
      { label: 'Available Stock', key: 'availableQuantity' },
    ],
    rows,
    data
  );
});

export const stockValuation = asyncHandler(async (req, res) => {
  const data = await reportService.stockValuationReport(req.user, req.query);
  return sendResult(
    req,
    res,
    'stock-valuation-report.csv',
    [
      { label: 'Category', key: 'category' },
      { label: 'Batches', key: 'batchCount' },
      { label: 'Units', key: 'totalUnits' },
      { label: 'Purchase Value (paise)', key: 'purchaseValuePaise' },
      { label: 'Selling Value (paise)', key: 'sellingValuePaise' },
    ],
    [data.active, data.expired],
    data
  );
});

export const writeOffs = asyncHandler(async (req, res) => {
  const data = await reportService.writeOffsReport(req.user, req.query);
  return sendResult(
    req,
    res,
    'write-offs-report.csv',
    [
      { label: 'Type', key: 'transactionType' },
      { label: 'Medicine', key: 'medicineName' },
      { label: 'Batch', key: 'batchNumber' },
      { label: 'Quantity', key: 'quantityWrittenOff' },
      { label: 'Unit Purchase (paise)', key: 'purchasePricePaise' },
      { label: 'Value (paise)', key: 'writeOffValuePaise' },
      { label: 'Reason', key: 'reason' },
      { label: 'Date', key: 'createdAt' },
    ],
    data.items,
    data
  );
});

export const verificationDiscrepancies = asyncHandler(async (req, res) => {
  const data = await reportService.verificationDiscrepanciesReport(req.user, req.query);
  return sendResult(
    req,
    res,
    'verification-discrepancies-report.csv',
    [
      { label: 'Medicine', key: 'medicineName' },
      { label: 'Variance Count', key: 'varianceCount' },
      { label: 'Net Variance Units', key: 'netVarianceUnits' },
      { label: 'Net Variance Value (paise)', key: 'netVarianceValuePaise' },
    ],
    data.byMedicine,
    data
  );
});

export const purchasing = asyncHandler(async (req, res) => {
  const data = await reportService.purchasingReport(req.user, req.query);
  const rows = [
    ...data.distributors.map((row) => ({ recordType: 'distributor_summary', ...row })),
    ...(data.orders?.items || []).map((row) => ({ recordType: 'purchase_order', ...row })),
  ];
  return sendResult(
    req,
    res,
    'purchasing-report.csv',
    [
      { label: 'Record Type', key: 'recordType' },
      { label: 'Distributor', key: 'distributorName' },
      { label: 'Orders', key: 'orderCount' },
      { label: 'Ordered Qty', key: 'orderedQuantity' },
      { label: 'Accepted Qty', key: 'acceptedQuantity' },
      { label: 'Rejected Qty', key: 'rejectedQuantity' },
      { label: 'Short Qty', key: 'shortQuantity' },
      { label: 'Avg Delivery Hours', key: 'avgDeliveryHours' },
      { label: 'Delivered Orders', key: 'deliveredOrderCount' },
      { label: 'On-time Deliveries', key: 'onTimeDeliveryCount' },
      { label: 'Order Number', key: 'orderNumber' },
      { label: 'Order Status', key: 'status' },
      { label: 'Expected Delivery', key: 'expectedDeliveryDate' },
      { label: 'First Confirmed Receipt', key: 'firstReceiptAt' },
    ],
    rows,
    data
  );
});
