import { SetMetadata } from '@nestjs/common';
import { Feature } from 'src/subscription/entities/usage-tracking.entity';

export const FEATURE_KEY = 'feature';
export const FeatureFlag = (feature: Feature) => SetMetadata(FEATURE_KEY, feature);
