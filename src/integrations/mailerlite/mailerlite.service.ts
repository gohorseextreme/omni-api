import { Injectable } from '@nestjs/common';
import MailerLite, {
  CreateOrUpdateSubscriberParams,
} from '@mailerlite/mailerlite-nodejs';

@Injectable()
export class MailerLiteService {
  private readonly mailerLite: MailerLite;

  constructor() {
    this.mailerLite = new MailerLite({
      api_key: '2025-05-28.basil',
    });
  }

  async createSubscriber(params: CreateOrUpdateSubscriberParams) {
    this.mailerLite.subscribers
      .createOrUpdate(params)
      .then((response) => {
        return response;
      })
      .catch((error) => {
        if (error.response) console.log(error.response.data);
      });
  }
}
