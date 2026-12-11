import { Router } from 'express'
import {
  createMunicipalityRate,
  createPackage,
  deactivateService,
  deletePackage,
  handleCatalogError,
  listAdminCatalog,
  updateMunicipalityRate,
  updatePackage,
  updateService,
} from '../controllers/adminCatalogController.js'
import { requireAuth } from '../middleware/authMiddleware.js'
import { requireAdmin } from '../middleware/roleMiddleware.js'

const router = Router()
const adminOnly = [requireAuth, requireAdmin]

router.get('/admin/catalog', adminOnly, listAdminCatalog)

router.patch('/services/:id', adminOnly, updateService)
router.delete('/services/:id', adminOnly, deactivateService)

router.post('/services/:serviceId/packages', adminOnly, createPackage)
router.patch('/packages/:id', adminOnly, updatePackage)
router.delete('/packages/:id', adminOnly, deletePackage)

router.post('/municipalities', adminOnly, createMunicipalityRate)
router.patch('/municipalities/:id', adminOnly, updateMunicipalityRate)

router.use(handleCatalogError)

export default router