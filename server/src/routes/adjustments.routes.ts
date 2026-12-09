import { Router } from 'express';
import { adjustmentInputSchema } from 'stockbill-shared';
import { validateBody } from '../middleware/validate.middleware.js';
import { parseListQuery } from '../lib/list.js';
import * as adjustmentsService from '../services/adjustments.service.js';

const router = Router();

router.get('/', (req, res) => {
  const base = parseListQuery(req.query);
  const query: adjustmentsService.AdjustmentListQuery = {
    ...base,
    reason: typeof req.query.reason === 'string' ? req.query.reason : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
  };
  res.json(adjustmentsService.listAdjustments(query));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ data: adjustmentsService.getAdjustmentById(id) });
});

router.post('/', validateBody(adjustmentInputSchema), (req, res) => {
  const adj = adjustmentsService.createAdjustment(req.body);
  res.status(201).json({ data: adj });
});

router.post('/:id/void', (req, res) => {
  const id = Number(req.params.id);
  const adj = adjustmentsService.voidAdjustment(id);
  res.json({ data: adj });
});

export default router;
