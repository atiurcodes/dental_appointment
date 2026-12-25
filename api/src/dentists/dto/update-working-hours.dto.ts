import {
  IsBoolean,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateWorkingHourDto {
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @IsOptional()
  @IsBoolean()
  isWorking?: boolean = true;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'startLocal must be HH:mm' })
  startLocal?: string;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'endLocal must be HH:mm' })
  endLocal?: string;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'breakStartLocal must be HH:mm' })
  breakStartLocal?: string | null;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'breakEndLocal must be HH:mm' })
  breakEndLocal?: string | null;
}
