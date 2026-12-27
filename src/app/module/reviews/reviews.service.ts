
import { prisma } from "../../lib/prisma";
import { IPostReview } from "./reviews.interface";

const createAReviews = async (
  eventId: string,
  userId: string,
  payload: IPostReview
) => {
  // 1. Check whether the event exists and is completed
  const event = await prisma.event.findUnique({
    where: {
      id: eventId,
    },
    select: {
      id: true,
      endAt: true,
    },
  });

  if (!event) {
    throw new Error("Event not found");
  }

  if (event.endAt >= new Date()) {
    throw new Error("You can only review completed events");
  }

  // 2. Check ticket ownership, event and successful payment
  const ticket = await prisma.ticket.findFirst({
    where: {
      id: payload.ticketId,
      eventId,
      ownerId: userId,
      status: {
        in: ["VALID", "USED"],
      },
      booking: {
        payments: {
          some: {
            status: "SUCCEEDED",
          },
        },
      },
    },
  });

  if (!ticket) {
    throw new Error(
      "You must have a confirmed ticket for this event to submit a review"
    );
  }

  // 3. Prevent duplicate review
  const existingReview = await prisma.review.findFirst({
    where: {
      eventId,
      userId,
    },
  });

  if (existingReview) {
    throw new Error("You have already reviewed this event");
  }

  // 4. Create review
  const result = await prisma.review.create({
    data: {
      eventId,
      userId,
      ticketId: payload.ticketId,
      rating: payload.rating,
      comment: payload.comment,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  return result;
};

// Get all approved reviews of an event
const eventWiseAllReviews = async (
  eventId: string,
  page = 1,
  limit = 10
) => {
  const skip = (page - 1) * limit;

  const event = await prisma.event.findUnique({
    where: {
      id: eventId,
    },
    select: {
      id: true,
    },
  });

  if (!event) {
    throw new Error("Event not found");
  }

  const where = {
    eventId,
    status: "APPROVED" as const,
  };

  const [reviews, totalReviews, averageResult] =
    await prisma.$transaction([
      prisma.review.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: "desc",
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),

      prisma.review.count({
        where,
      }),

      prisma.review.aggregate({
        where,
        _avg: {
          rating: true,
        },
      }),
    ]);

  return {
    averageRating: averageResult._avg.rating ?? 0,
    totalReviews,
    currentPage: page,
    totalPages: Math.ceil(totalReviews / limit),
    reviews,
  };
};

export const reviewService = {
  createAReviews,
  eventWiseAllReviews,
};
