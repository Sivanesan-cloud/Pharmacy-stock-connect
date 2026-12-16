import StockTransaction from '../models/StockTransaction.js';
export const recordTransaction = (session, data) => StockTransaction.create([data], { session });
