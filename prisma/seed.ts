import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/auth/password'

const prisma = new PrismaClient()

async function main() {
  console.log('Starting seed...')
  
  // Hash password for test users
  const hashedPassword = await hashPassword('password123')
  
  // Create test agent user
  const testAgent = await prisma.user.upsert({
    where: { email: 'agent@test.com' },
    update: {},
    create: {
      email: 'agent@test.com',
      name: 'Test Agent',
      role: 'agent',
      passwordHash: hashedPassword,
      isActive: true,
    },
  })
  
  console.log('Created test agent:', testAgent.email)
  
  // Create test admin user
  const testAdmin = await prisma.user.upsert({
    where: { email: 'admin@test.com' },
    update: {},
    create: {
      email: 'admin@test.com',
      name: 'Test Admin',
      role: 'admin',
      passwordHash: hashedPassword,
      isActive: true,
    },
  })
  
  console.log('Created test admin:', testAdmin.email)
  
  // Create test customer user (no password needed)
  const testCustomer = await prisma.user.upsert({
    where: { email: 'customer@test.com' },
    update: {},
    create: {
      email: 'customer@test.com',
      name: 'Test Customer',
      role: 'customer',
      isActive: true,
    },
  })
  
  console.log('Created test customer:', testCustomer.email)
  
  console.log('Seed completed successfully!')
  console.log('')
  console.log('='.repeat(50))
  console.log('TEST CREDENTIALS:')
  console.log('='.repeat(50))
  console.log('Agent Login:')
  console.log('  Email: agent@test.com')
  console.log('  Password: password123')
  console.log('')
  console.log('Admin Login:')
  console.log('  Email: admin@test.com')
  console.log('  Password: password123')
  console.log('')
  console.log('Customer Login (magic link):')
  console.log('  Email: customer@test.com')
  console.log('='.repeat(50))
}

main()
  .catch((e) => {
    console.error('Error seeding database:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })