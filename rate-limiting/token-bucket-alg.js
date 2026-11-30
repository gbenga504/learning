// The max capacity the bucket can hold per second
// For now, we also set this to the refill rate per second so users cannot abuse our API
const BUCKET_CAPACITY = 100;
// The number of tokens we refill per sec
const REFILL_RATE_PER_SEC = 100;

class TokenBucketAlgorithm {
  constructor() {
    this.bucket = new Map();
  }

  refillBucket(userId) {
    const userTokenMap = this.bucket.get(userId);
    const currentTime = performance.now();

    if (!userTokenMap) {
      this.bucket.set(userId, {
        lastRefillTime: currentTime,
        remainingTokens: BUCKET_CAPACITY,
      });

      return;
    }

    const elapsedTimeSecs = (currentTime - userTokenMap.lastRefillTime) / 1_000;
    const newTokens = elapsedTimeSecs * REFILL_RATE_PER_SEC;

    if (newTokens > 0) {
      // We want to make sure that the number of remaining tokens does not exceed
      // the bucket capacity
      const remainingTokens = Math.min(
        userTokenMap.remainingTokens + newTokens,
        BUCKET_CAPACITY,
      );

      this.bucket.set(userId, {
        lastRefillTime: currentTime,
        remainingTokens,
      });
    }
  }

  drainBucket(userId) {
    const userTokenMap = this.bucket.get(userId);
    const remainingTokens = userTokenMap.remainingTokens;

    if (remainingTokens < 1) {
      throw new Error(
        `Request 429: Too many request, please try again in a second. Remaining tokens is ${remainingTokens}`,
      );
    }

    this.bucket.set(userId, {
      ...userTokenMap,
      remainingTokens: userTokenMap.remainingTokens - 1,
    });
  }

  handle(userId) {
    // Refill the token bucket for this user
    this.refillBucket(userId);

    // Deduct from the token bucket for this user
    this.drainBucket(userId);

    return {
      status: "OK",
      data: {
        message:
          "Request 200: Successfully handle rate limiting for user request",
        remainingTokens: this.bucket.get(userId).remainingTokens,
      },
    };
  }
}

const tokenBucketAlgorithm = new TokenBucketAlgorithm();

// Example 1: Normal rate limiting handling
for (let i = 0; i <= 200; i++) {
  tokenBucketAlgorithm.handle("user-1");
}
