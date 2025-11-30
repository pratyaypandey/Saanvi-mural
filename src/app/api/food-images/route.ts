import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import sharp from 'sharp'
import { writeFile } from 'fs/promises'
import path from 'path'

const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50MB
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif']

export async function GET() {
  try {
    const images = await prisma.foodImage.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
      select: {
        id: true,
        filename: true,
        alt: true,
        fileSize: true,
        dimensions: true,
        uploadedAt: true
      }
    })

    // Add URL field dynamically based on filename
    const imagesWithUrls = images.map(image => ({
      ...image,
      url: `/images/food/${image.filename}`
    }))

    return NextResponse.json(imagesWithUrls)
  } catch (error) {
    console.error('Fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch food images' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File
    const alt = formData.get('alt') as string

    if (!file) {
      return NextResponse.json(
        { error: 'No file provided' },
        { status: 400 }
      )
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB` },
        { status: 400 }
      )
    }

    // Validate file type
    if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Unsupported file type. Please use JPEG, PNG, WebP, or AVIF' },
        { status: 400 }
      )
    }

    // Generate unique filename
    const timestamp = Date.now()
    const fileExtension = file.name.split('.').pop()
    const filename = `food-${timestamp}.${fileExtension}`

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Get image dimensions using Sharp
    let dimensions = null
    try {
      const metadata = await sharp(buffer).metadata()
      dimensions = {
        width: metadata.width || 0,
        height: metadata.height || 0
      }
    } catch (error) {
      console.warn('Could not get image dimensions:', error)
      dimensions = { width: 0, height: 0 }
    }

    // Save file to public/images/food directory
    const publicDir = path.join(process.cwd(), 'public', 'images', 'food')
    const filePath = path.join(publicDir, filename)

    await writeFile(filePath, buffer)

    // Save to database
    const image = await prisma.foodImage.create({
      data: {
        filename,
        alt: alt || filename.replace(/\.[^/.]+$/, ""),
        fileSize: file.size,
        mimeType: file.type,
        dimensions,
        order: 0
      }
    })

    return NextResponse.json({
      ...image,
      url: `/images/food/${filename}`
    })
  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json(
      { error: 'Failed to upload food image' },
      { status: 500 }
    )
  }
}
