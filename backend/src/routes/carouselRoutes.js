import { Router } from 'express'
import {
  createCarouselSlide,
  deleteCarouselSlide,
  listCarouselSlides,
  updateCarouselSlide,
} from '../controllers/carouselController.js'
import { handleCatalogError } from '../controllers/adminCatalogController.js'
import { requireAuth } from '../middleware/authMiddleware.js'
import { requireAdmin } from '../middleware/roleMiddleware.js'

const router = Router()
const adminOnly = [requireAuth, requireAdmin]

router.get('/', listCarouselSlides)
router.post('/', adminOnly, createCarouselSlide)
router.patch('/:id', adminOnly, updateCarouselSlide)
router.delete('/:id', adminOnly, deleteCarouselSlide)

router.use(handleCatalogError)

export default router
