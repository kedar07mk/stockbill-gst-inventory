import { Router } from 'express';
import { itemInputSchema } from 'stockbill-shared';
import { validateBody } from '../middleware/validate.middleware.js';
import { parseListQuery } from '../lib/list.js';
import * as itemsService from '../services/items.service.js';

const router = Router();

router.get('/', (req, res) => {
  const query = parseListQuery(req.query);
  res.json(itemsService.listItems(query));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ data: itemsService.getItemById(id) });
});

router.get('/:id/ledger', (req, res) => {
  const id = Number(req.params.id);
  const query = parseListQuery(req.query);
  res.json(itemsService.getItemLedger(id, query));
});

router.post('/', validateBody(itemInputSchema), (req, res) => {
  const item = itemsService.createItem(req.body);
  res.status(201).json({ data: item });
});

router.put('/:id', validateBody(itemInputSchema), (req, res) => {
  const id = Number(req.params.id);
  const item = itemsService.updateItem(id, req.body);
  res.json({ data: item });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const result = itemsService.deactivateItem(id);
  res.json(result);
});

router.post('/:id/activate', (req, res) => {
  const id = Number(req.params.id);
  const item = itemsService.activateItem(id);
  res.json({ data: item });
});

export default router;
