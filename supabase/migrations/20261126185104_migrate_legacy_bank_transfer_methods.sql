-- Migrate historical ReceivablePayment.method legacy keys to the structured snapshot format ("bank_transfer|<bank> · <title>").
UPDATE public."ReceivablePayment"
SET method = CASE method
  WHEN 'bank_transfer_mcb_muhammad_aslam_bhatti_company' THEN 'bank_transfer|MCB Islamic Bank Limited · Muhammad Aslam Bhatti & Company'
  WHEN 'bank_transfer_meezan_muhammad_aslam_bhatti' THEN 'bank_transfer|Meezan Bank Limited · Muhammad Aslam Bhatti'
  WHEN 'bank_transfer_easypaisa_muhammad_haris' THEN 'bank_transfer|EasyPaisa · Muhammad Haris'
  WHEN 'bank_transfer_jazzcash_muhammad_haris' THEN 'bank_transfer|JazzCash · Muhammad Haris'
  ELSE method
END
WHERE method IN (
  'bank_transfer_mcb_muhammad_aslam_bhatti_company',
  'bank_transfer_meezan_muhammad_aslam_bhatti',
  'bank_transfer_easypaisa_muhammad_haris',
  'bank_transfer_jazzcash_muhammad_haris'
);
