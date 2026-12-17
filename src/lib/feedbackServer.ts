import { FeedbackItem } from '@/types';

export const memoryFeedbacks: FeedbackItem[] = [];

export function addMemoryFeedback(item: FeedbackItem): void {
  const idx = memoryFeedbacks.findIndex((f) => f.id === item.id);
  if (idx >= 0) {
    memoryFeedbacks[idx] = item;
  } else {
    memoryFeedbacks.unshift(item);
  }
  if (memoryFeedbacks.length > 500) {
    memoryFeedbacks.length = 500;
  }
}

export function resolveMemoryFeedback(id: string, adminResponse: string): void {
  const target = memoryFeedbacks.find((f) => f.id === id);
  if (target) {
    target.status = 'resolved';
    target.adminResponse = adminResponse;
  }
}
