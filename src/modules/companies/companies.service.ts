import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Company } from '@entities/company.entity';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompaniesService {
  constructor(
    @InjectRepository(Company)
    private readonly companyRepository: Repository<Company>,
  ) {}

  /**
   * Create company
   * @param createCompanyDto - Create company DTO
   * @returns Promise<Company>
   */
  async createCompany(createCompanyDto: CreateCompanyDto): Promise<Company> {
    const company = this.companyRepository.create(createCompanyDto);
    await this.companyRepository.save(company);
    return company;
  }

  /**
   * Find company by phone
   * @param phone - Phone number
   * @returns Promise<Company | null>
   */
  async findCompanyByPhone(phone: string): Promise<Company | null> {
    const company = await this.companyRepository.findOne({
      where: {
        phone,
      },
      relations: ['teams'],
    });

    return company;
  }

  /**
   * Update company
   * @param id - Company ID
   * @param updateCompanyDto - Update company DTO
   * @returns Promise<Company>
   */
  async updateCompany(id: string, updateCompanyDto: UpdateCompanyDto) {
    const company = await this.companyRepository.findOne({
      where: { id: parseInt(id) },
    });
    if (!company) {
      throw new NotFoundException('Company not found');
    }
    const updatedCompany = this.companyRepository.merge(
      company,
      updateCompanyDto,
    );
    await this.companyRepository.save(updatedCompany);
    return updatedCompany;
  }
}
