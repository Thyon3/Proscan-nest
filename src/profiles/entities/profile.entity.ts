/**
 * Profile entity representing a user's profile in the database.
 *
 * This matches the Prisma Profile model structure.
 */
export class Profile {
  id: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
  isPro: boolean;
  proUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

