import { Router } from 'express';
import { customerInputSchema } from 'stockbill-shared';
import { validateBody } from '../middleware/validate.middleware.js';
import { parseListQuery } from '../lib/list.js';
import * as customersService from '../services/customers.service.js';

const router = Router();

router.get('/', (req, res) => {
  const query = parseListQuery(req.query);
  res.json(customersService.listCustomers(query));
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ data: customersService.getCustomerById(id) });
});

router.post('/', validateBody(customerInputSchema), (req, res) => {
  const result = customersService.createCustomer(req.body);
  res.status(201).json(result);
});

router.put('/:id', validateBody(customerInputSchema), (req, res) => {
  const id = Number(req.params.id);
  const result = customersService.updateCustomer(id, req.body);
  res.json(result);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const customer = customersService.deactivateCustomer(id);
  res.json({ data: customer });
});

router.post('/:id/activate', (req, res) => {
  const id = Number(req.params.id);
  const customer = customersService.activateCustomer(id);
  res.json({ data: customer });
});

export default router;
