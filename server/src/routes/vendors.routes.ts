import { Router } from 'express';
import { vendorInputSchema } from 'stockbill-shared';
import { validateBody } from '../middleware/validate.middleware.js';
import { parseListQuery } from '../lib/list.js';
import * as vendorsService from '../services/vendors.service.js';

const router = Router();

router.get('/', (req, res) => {
  const query = parseListQuery(req.query);
  res.json(vendorsService.listVendors(query));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ data: vendorsService.getVendorById(id) });
});

router.post('/', validateBody(vendorInputSchema), (req, res) => {
  const result = vendorsService.createVendor(req.body);
  res.status(201).json(result);
});

router.put('/:id', validateBody(vendorInputSchema), (req, res) => {
  const id = Number(req.params.id);
  const result = vendorsService.updateVendor(id, req.body);
  res.json(result);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const vendor = vendorsService.deactivateVendor(id);
  res.json({ data: vendor });
});

router.post('/:id/activate', (req, res) => {
  const id = Number(req.params.id);
  const vendor = vendorsService.activateVendor(id);
  res.json({ data: vendor });
});

export default router;
